import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

type User = {
  id: string;
  name: string;
  login_id: string;
  role: string;
};

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const storedToken = await AsyncStorage.getItem('token');
      const storedUser = await AsyncStorage.getItem('user');
      
      if (storedToken && storedUser) {
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
        setIsLoggedIn(true);
      }
    } catch (error) {
      console.error('Auth check error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setIsLoggedIn(false);
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (!isLoggedIn) {
    return <LoginScreen onLoginSuccess={(token, user) => {
      setToken(token);
      setUser(user);
      setIsLoggedIn(true);
    }} />;
  }

  if (user?.role === 'Admin') {
    return <AdminDashboard user={user} token={token!} onLogout={handleLogout} />;
  }

  return <EmployeeHome user={user!} token={token!} onLogout={handleLogout} />;
}

// Login Screen
function LoginScreen({ onLoginSuccess }: { onLoginSuccess: (token: string, user: User) => void }) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!loginId || !password) {
      Alert.alert('Error', 'Please enter login ID and password');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login_id: loginId, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        Alert.alert('Login Failed', data.detail || 'Invalid credentials');
        return;
      }

      // Store token and user
      await AsyncStorage.setItem('token', data.token);
      await AsyncStorage.setItem('user', JSON.stringify(data.employee));

      onLoginSuccess(data.token, data.employee);
    } catch (error) {
      Alert.alert('Error', 'Network error. Please try again.');
      console.error('Login error:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        <View style={styles.loginContainer}>
          <Text style={styles.title}>Powerloom Factory</Text>
          <Text style={styles.subtitle}>Workforce Tracking</Text>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Login ID</Text>
            <TextInput
              style={styles.input}
              value={loginId}
              onChangeText={setLoginId}
              placeholder="Enter your login ID"
              autoCapitalize="none"
              editable={!loading}
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              secureTextEntry
              editable={!loading}
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.disabledButton]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>LOGIN</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Employee Home Screen
function EmployeeHome({ user, token, onLogout }: { user: User; token: string; onLogout: () => void }) {
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showProduction, setShowProduction] = useState(false);

  useEffect(() => {
    fetchStatus();
  }, []);

  const fetchStatus = async () => {
    try {
      const response = await fetch(`${API_URL}/api/attendance/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();
      setStatus(data);
    } catch (error) {
      console.error('Status fetch error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckIn = async () => {
    setActionLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/attendance/checkin`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      if (response.ok) {
        Alert.alert('Success', data.message);
        fetchStatus();
      } else {
        Alert.alert('Error', data.detail);
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setActionLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/attendance/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      if (response.ok) {
        Alert.alert('Success', `${data.message}\nDuration: ${data.duration_minutes} minutes`);
        fetchStatus();
      } else {
        Alert.alert('Error', data.detail);
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (showProduction) {
    return (
      <ProductionScreen
        token={token}
        onBack={() => {
          setShowProduction(false);
          fetchStatus();
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Welcome, {user.name}</Text>
            <Text style={styles.headerSubtitle}>Employee Dashboard</Text>
          </View>
          <TouchableOpacity onPress={onLogout} style={styles.logoutButton}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Status Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Current Status</Text>
          <View style={styles.statusBadge}>
            <View style={[styles.statusDot, { backgroundColor: status?.is_checked_in ? '#22c55e' : '#ef4444' }]} />
            <Text style={styles.statusText}>
              {status?.is_checked_in ? 'CHECKED IN' : 'CHECKED OUT'}
            </Text>
          </View>
          <Text style={styles.hoursText}>Today's Hours: {status?.total_hours || 0} hrs</Text>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonGroup}>
          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.checkInButton,
              (actionLoading || status?.is_checked_in) && styles.disabledButton,
            ]}
            onPress={handleCheckIn}
            disabled={actionLoading || status?.is_checked_in}
          >
            <Text style={styles.actionButtonText}>CHECK IN</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.checkOutButton,
              (actionLoading || !status?.is_checked_in) && styles.disabledButton,
            ]}
            onPress={handleCheckOut}
            disabled={actionLoading || !status?.is_checked_in}
          >
            <Text style={styles.actionButtonText}>CHECK OUT</Text>
          </TouchableOpacity>
        </View>

        {/* Production Entry Button */}
        <TouchableOpacity
          style={[
            styles.productionButton,
            (!status?.production_allowed || status?.production_submitted) && styles.disabledButton,
          ]}
          onPress={() => setShowProduction(true)}
          disabled={!status?.production_allowed || status?.production_submitted}
        >
          <Text style={styles.productionButtonText}>
            {status?.production_submitted ? 'PRODUCTION SUBMITTED' : 'ENTER PRODUCTION'}
          </Text>
          {!status?.production_allowed && (
            <Text style={styles.productionHint}>Complete at least one check-out first</Text>
          )}
        </TouchableOpacity>

        {/* Sessions */}
        {status?.sessions && status.sessions.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Today's Sessions</Text>
            {status.sessions.map((session: any, index: number) => (
              <View key={session.id} style={styles.sessionItem}>
                <Text style={styles.sessionText}>
                  Session {index + 1}: {new Date(session.check_in).toLocaleTimeString()}
                  {session.check_out ? ` - ${new Date(session.check_out).toLocaleTimeString()}` : ' (In Progress)'}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// Production Entry Screen
function ProductionScreen({ token, onBack }: { token: string; onBack: () => void }) {
  const [looms, setLooms] = useState<any[]>([]);
  const [outputs, setOutputs] = useState<{ [key: string]: string }>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchLooms();
  }, []);

  const fetchLooms = async () => {
    try {
      const response = await fetch(`${API_URL}/api/production/assigned-looms`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();
      setLooms(data.looms);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch looms');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    // Validate
    const productions = looms
      .map((loom) => ({
        loom_id: loom.id,
        output: parseInt(outputs[loom.id] || '0'),
      }))
      .filter((p) => p.output > 0);

    if (productions.length === 0) {
      Alert.alert('Error', 'Please enter at least one production output');
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/api/production/submit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ productions }),
      });

      const data = await response.json();

      if (response.ok) {
        Alert.alert(
          'Success',
          `Production submitted successfully!\nTotal entries: ${data.productions_count}`,
          [{ text: 'OK', onPress: onBack }]
        );
      } else {
        Alert.alert('Error', data.detail);
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Production Entry</Text>
            <TouchableOpacity onPress={onBack} style={styles.backButton}>
              <Text style={styles.backButtonText}>← Back</Text>
            </TouchableOpacity>
          </View>

          {looms.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.emptyText}>No looms assigned to you yet.</Text>
            </View>
          ) : (
            looms.map((loom) => (
              <View key={loom.id} style={styles.card}>
                <Text style={styles.loomName}>{loom.loom_name}</Text>
                <Text style={styles.loomType}>Type: {loom.type}</Text>
                <Text style={styles.loomRate}>Rate: ₹{loom.rate_per_saree}/saree</Text>

                <View style={styles.inputContainer}>
                  <Text style={styles.label}>Number of Sarees Produced</Text>
                  <TextInput
                    style={styles.input}
                    value={outputs[loom.id] || ''}
                    onChangeText={(text) => setOutputs({ ...outputs, [loom.id]: text })}
                    keyboardType="numeric"
                    placeholder="0"
                    editable={!submitting}
                  />
                </View>
              </View>
            ))
          )}

          {looms.length > 0 && (
            <TouchableOpacity
              style={[styles.primaryButton, submitting && styles.disabledButton]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>SUBMIT PRODUCTION</Text>
              )}
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Admin Dashboard
function AdminDashboard({ user, token, onLogout }: { user: User; token: string; onLogout: () => void }) {
  const [activeTab, setActiveTab] = useState<'employees' | 'looms' | 'assignments' | 'reports'>('employees');

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Admin Dashboard</Text>
          <Text style={styles.headerSubtitle}>Welcome, {user.name}</Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutButton}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {/* Tab Navigation */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'employees' && styles.activeTab]}
          onPress={() => setActiveTab('employees')}
        >
          <Text style={[styles.tabText, activeTab === 'employees' && styles.activeTabText]}>Employees</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'looms' && styles.activeTab]}
          onPress={() => setActiveTab('looms')}
        >
          <Text style={[styles.tabText, activeTab === 'looms' && styles.activeTabText]}>Looms</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'assignments' && styles.activeTab]}
          onPress={() => setActiveTab('assignments')}
        >
          <Text style={[styles.tabText, activeTab === 'assignments' && styles.activeTabText]}>Assign</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'reports' && styles.activeTab]}
          onPress={() => setActiveTab('reports')}
        >
          <Text style={[styles.tabText, activeTab === 'reports' && styles.activeTabText]}>Reports</Text>
        </TouchableOpacity>
      </View>

      {/* Tab Content */}
      <ScrollView style={styles.flexOne}>
        {activeTab === 'employees' && <EmployeesTab token={token} />}
        {activeTab === 'looms' && <LoomsTab token={token} />}
        {activeTab === 'assignments' && <AssignmentsTab token={token} />}
        {activeTab === 'reports' && <ReportsTab token={token} />}
      </ScrollView>
    </SafeAreaView>
  );
}

// Admin Tabs
function EmployeesTab({ token }: { token: string }) {
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: '', login_id: '', password: '', role: 'Employee' });

  useEffect(() => {
    fetchEmployees();
  }, []);

  const fetchEmployees = async () => {
    try {
      const response = await fetch(`${API_URL}/api/admin/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setEmployees(data.employees);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch employees');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!formData.name || !formData.login_id || !formData.password) {
      Alert.alert('Error', 'All fields are required');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/admin/employees`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        Alert.alert('Success', 'Employee created');
        setFormData({ name: '', login_id: '', password: '', role: 'Employee' });
        setShowForm(false);
        fetchEmployees();
      } else {
        const data = await response.json();
        Alert.alert('Error', data.detail);
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    }
  };

  const handleDelete = async (id: string) => {
    Alert.alert('Confirm Delete', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await fetch(`${API_URL}/api/admin/employees/${id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
            fetchEmployees();
          } catch (error) {
            Alert.alert('Error', 'Failed to delete');
          }
        },
      },
    ]);
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View style={styles.tabContent}>
      <TouchableOpacity style={styles.addButton} onPress={() => setShowForm(!showForm)}>
        <Text style={styles.addButtonText}>{showForm ? '✕ Cancel' : '+ Add Employee'}</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>New Employee</Text>
          <TextInput
            style={styles.input}
            placeholder="Name"
            value={formData.name}
            onChangeText={(text) => setFormData({ ...formData, name: text })}
          />
          <TextInput
            style={styles.input}
            placeholder="Login ID"
            value={formData.login_id}
            onChangeText={(text) => setFormData({ ...formData, login_id: text })}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            value={formData.password}
            onChangeText={(text) => setFormData({ ...formData, password: text })}
            secureTextEntry
          />
          <View style={styles.roleButtons}>
            <TouchableOpacity
              style={[styles.roleButton, formData.role === 'Employee' && styles.roleButtonActive]}
              onPress={() => setFormData({ ...formData, role: 'Employee' })}
            >
              <Text style={styles.roleButtonText}>Employee</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roleButton, formData.role === 'Admin' && styles.roleButtonActive]}
              onPress={() => setFormData({ ...formData, role: 'Admin' })}
            >
              <Text style={styles.roleButtonText}>Admin</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.primaryButton} onPress={handleCreate}>
            <Text style={styles.primaryButtonText}>CREATE</Text>
          </TouchableOpacity>
        </View>
      )}

      {employees.map((emp) => (
        <View key={emp.id} style={styles.listItem}>
          <View style={styles.listItemContent}>
            <Text style={styles.listItemTitle}>{emp.name}</Text>
            <Text style={styles.listItemSubtitle}>ID: {emp.login_id} • {emp.role}</Text>
          </View>
          <TouchableOpacity onPress={() => handleDelete(emp.id)} style={styles.deleteButton}>
            <Text style={styles.deleteButtonText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function LoomsTab({ token }: { token: string }) {
  const [looms, setLooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ loom_name: '', type: '', rate_per_saree: '' });

  useEffect(() => {
    fetchLooms();
  }, []);

  const fetchLooms = async () => {
    try {
      const response = await fetch(`${API_URL}/api/admin/looms`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setLooms(data.looms);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch looms');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!formData.loom_name || !formData.type || !formData.rate_per_saree) {
      Alert.alert('Error', 'All fields are required');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/admin/looms`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...formData,
          rate_per_saree: parseFloat(formData.rate_per_saree),
        }),
      });

      if (response.ok) {
        Alert.alert('Success', 'Loom created');
        setFormData({ loom_name: '', type: '', rate_per_saree: '' });
        setShowForm(false);
        fetchLooms();
      } else {
        const data = await response.json();
        Alert.alert('Error', data.detail);
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    }
  };

  const handleDelete = async (id: string) => {
    Alert.alert('Confirm Delete', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await fetch(`${API_URL}/api/admin/looms/${id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
            fetchLooms();
          } catch (error) {
            Alert.alert('Error', 'Failed to delete');
          }
        },
      },
    ]);
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View style={styles.tabContent}>
      <TouchableOpacity style={styles.addButton} onPress={() => setShowForm(!showForm)}>
        <Text style={styles.addButtonText}>{showForm ? '✕ Cancel' : '+ Add Loom'}</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>New Loom</Text>
          <TextInput
            style={styles.input}
            placeholder="Loom Name"
            value={formData.loom_name}
            onChangeText={(text) => setFormData({ ...formData, loom_name: text })}
          />
          <TextInput
            style={styles.input}
            placeholder="Type"
            value={formData.type}
            onChangeText={(text) => setFormData({ ...formData, type: text })}
          />
          <TextInput
            style={styles.input}
            placeholder="Rate per Saree (₹)"
            value={formData.rate_per_saree}
            onChangeText={(text) => setFormData({ ...formData, rate_per_saree: text })}
            keyboardType="numeric"
          />
          <TouchableOpacity style={styles.primaryButton} onPress={handleCreate}>
            <Text style={styles.primaryButtonText}>CREATE</Text>
          </TouchableOpacity>
        </View>
      )}

      {looms.map((loom) => (
        <View key={loom.id} style={styles.listItem}>
          <View style={styles.listItemContent}>
            <Text style={styles.listItemTitle}>{loom.loom_name}</Text>
            <Text style={styles.listItemSubtitle}>
              {loom.type} • ₹{loom.rate_per_saree}/saree
            </Text>
          </View>
          <TouchableOpacity onPress={() => handleDelete(loom.id)} style={styles.deleteButton}>
            <Text style={styles.deleteButtonText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function AssignmentsTab({ token }: { token: string }) {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [looms, setLooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [selectedLoom, setSelectedLoom] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [assignmentsRes, employeesRes, loomsRes] = await Promise.all([
        fetch(`${API_URL}/api/admin/assignments`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/admin/employees`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/admin/looms`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      const [assignmentsData, employeesData, loomsData] = await Promise.all([
        assignmentsRes.json(),
        employeesRes.json(),
        loomsRes.json(),
      ]);

      setAssignments(assignmentsData.assignments);
      setEmployees(employeesData.employees.filter((e: any) => e.role === 'Employee'));
      setLooms(loomsData.looms);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  const handleAssign = async () => {
    if (!selectedEmployee || !selectedLoom) {
      Alert.alert('Error', 'Please select both employee and loom');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/admin/assignments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          employee_id: selectedEmployee,
          loom_id: selectedLoom,
        }),
      });

      if (response.ok) {
        Alert.alert('Success', 'Loom assigned');
        setSelectedEmployee('');
        setSelectedLoom('');
        setShowForm(false);
        fetchData();
      } else {
        const data = await response.json();
        Alert.alert('Error', data.detail);
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    }
  };

  const handleRemove = async (id: string) => {
    Alert.alert('Confirm Remove', 'Remove this assignment?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await fetch(`${API_URL}/api/admin/assignments/${id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
            fetchData();
          } catch (error) {
            Alert.alert('Error', 'Failed to remove');
          }
        },
      },
    ]);
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View style={styles.tabContent}>
      <TouchableOpacity style={styles.addButton} onPress={() => setShowForm(!showForm)}>
        <Text style={styles.addButtonText}>{showForm ? '✕ Cancel' : '+ Assign Loom'}</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Assign Loom to Employee</Text>
          
          <Text style={styles.label}>Select Employee</Text>
          <ScrollView horizontal style={styles.chipContainer}>
            {employees.map((emp) => (
              <TouchableOpacity
                key={emp.id}
                style={[styles.chip, selectedEmployee === emp.id && styles.chipActive]}
                onPress={() => setSelectedEmployee(emp.id)}
              >
                <Text style={styles.chipText}>{emp.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.label}>Select Loom</Text>
          <ScrollView horizontal style={styles.chipContainer}>
            {looms.map((loom) => (
              <TouchableOpacity
                key={loom.id}
                style={[styles.chip, selectedLoom === loom.id && styles.chipActive]}
                onPress={() => setSelectedLoom(loom.id)}
              >
                <Text style={styles.chipText}>{loom.loom_name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TouchableOpacity style={styles.primaryButton} onPress={handleAssign}>
            <Text style={styles.primaryButtonText}>ASSIGN</Text>
          </TouchableOpacity>
        </View>
      )}

      {assignments.map((assignment) => (
        <View key={assignment.id} style={styles.listItem}>
          <View style={styles.listItemContent}>
            <Text style={styles.listItemTitle}>{assignment.employee_name}</Text>
            <Text style={styles.listItemSubtitle}>→ {assignment.loom_name}</Text>
          </View>
          <TouchableOpacity onPress={() => handleRemove(assignment.id)} style={styles.deleteButton}>
            <Text style={styles.deleteButtonText}>Remove</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function ReportsTab({ token }: { token: string }) {
  const [reportType, setReportType] = useState<'production' | 'attendance' | 'wages'>('production');
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/admin/reports/${reportType}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      
      if (reportType === 'production') setData(result.productions);
      if (reportType === 'attendance') setData(result.attendance);
      if (reportType === 'wages') setData(result.wages);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportType]);

  return (
    <View style={styles.tabContent}>
      <View style={styles.reportTypeButtons}>
        <TouchableOpacity
          style={[styles.reportTypeButton, reportType === 'production' && styles.reportTypeButtonActive]}
          onPress={() => setReportType('production')}
        >
          <Text style={styles.reportTypeButtonText}>Production</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.reportTypeButton, reportType === 'attendance' && styles.reportTypeButtonActive]}
          onPress={() => setReportType('attendance')}
        >
          <Text style={styles.reportTypeButtonText}>Attendance</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.reportTypeButton, reportType === 'wages' && styles.reportTypeButtonActive]}
          onPress={() => setReportType('wages')}
        >
          <Text style={styles.reportTypeButtonText}>Wages</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />
      ) : (
        <View>
          {reportType === 'production' && data.map((item, index) => (
            <View key={index} style={styles.reportCard}>
              <Text style={styles.reportTitle}>{item.employee_name} - {item.loom_name}</Text>
              <Text style={styles.reportText}>Date: {item.date}</Text>
              <Text style={styles.reportText}>Output: {item.output} sarees</Text>
              <Text style={styles.reportText}>Rate: ₹{item.rate_at_time}</Text>
              <Text style={styles.reportWage}>Wage: ₹{item.wage.toFixed(2)}</Text>
            </View>
          ))}

          {reportType === 'attendance' && data.map((item, index) => (
            <View key={index} style={styles.reportCard}>
              <Text style={styles.reportTitle}>{item.employee_name}</Text>
              <Text style={styles.reportText}>Date: {item.date}</Text>
              <Text style={styles.reportText}>Sessions: {item.sessions_count}</Text>
              <Text style={styles.reportWage}>Total Hours: {item.total_hours} hrs</Text>
            </View>
          ))}

          {reportType === 'wages' && data.map((item, index) => (
            <View key={index} style={styles.reportCard}>
              <Text style={styles.reportTitle}>{item.employee_name}</Text>
              <Text style={styles.reportText}>Date: {item.date}</Text>
              <Text style={styles.reportText}>Base Wage: ₹{item.total_wage.toFixed(2)}</Text>
              <Text style={styles.reportText}>Bonus: ₹{item.bonus.toFixed(2)}</Text>
              <Text style={styles.reportWage}>Final Pay: ₹{item.final_pay.toFixed(2)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f3f4f6',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
  },
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  loginContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1e293b',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 18,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 48,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#64748b',
    marginTop: 2,
  },
  logoutButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#ef4444',
    borderRadius: 8,
  },
  logoutText: {
    color: '#fff',
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 8,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
  },
  hoursText: {
    fontSize: 14,
    color: '#64748b',
    marginTop: 4,
  },
  buttonGroup: {
    marginBottom: 16,
  },
  actionButton: {
    paddingVertical: 20,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  checkInButton: {
    backgroundColor: '#22c55e',
  },
  checkOutButton: {
    backgroundColor: '#ef4444',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  productionButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 20,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 16,
  },
  productionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  productionHint: {
    color: '#fff',
    fontSize: 12,
    marginTop: 4,
    opacity: 0.8,
  },
  disabledButton: {
    opacity: 0.5,
  },
  sessionItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  sessionText: {
    fontSize: 14,
    color: '#475569',
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#1e293b',
  },
  primaryButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  backButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#64748b',
    borderRadius: 8,
  },
  backButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  loomName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 4,
  },
  loomType: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 2,
  },
  loomRate: {
    fontSize: 14,
    color: '#22c55e',
    fontWeight: '600',
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 16,
    color: '#64748b',
    textAlign: 'center',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  tab: {
    flex: 1,
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTab: {
    borderBottomColor: '#2563eb',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  activeTabText: {
    color: '#2563eb',
  },
  tabContent: {
    padding: 16,
  },
  addButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  roleButtons: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  roleButton: {
    flex: 1,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  roleButtonActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  roleButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  listItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 8,
  },
  listItemContent: {
    flex: 1,
  },
  listItemTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
  },
  listItemSubtitle: {
    fontSize: 14,
    color: '#64748b',
    marginTop: 2,
  },
  deleteButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#ef4444',
    borderRadius: 6,
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  chipContainer: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 20,
    marginRight: 8,
    backgroundColor: '#f8fafc',
  },
  chipActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  chipText: {
    fontSize: 14,
    color: '#475569',
  },
  reportTypeButtons: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  reportTypeButton: {
    flex: 1,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  reportTypeButtonActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  reportTypeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  reportCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#2563eb',
  },
  reportTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 8,
  },
  reportText: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 4,
  },
  reportWage: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#22c55e',
    marginTop: 4,
  },
});