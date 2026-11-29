import { useEffect, useState } from 'react';
import { apiRequest, setAccessToken } from './api.js';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0, totalPages: 0, hasNext: false, hasPrev: false });
  const [filters, setFilters] = useState({ status: '', priority: '', page: 1 });
  const [newTask, setNewTask] = useState({ title: '', priority: 'MEDIUM' });
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskError, setTaskError] = useState('');

  const [orders, setOrders] = useState([]);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingMsg, setBillingMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest('/api/v1/auth/refresh', { method: 'POST' }, false);
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
      } catch {
        setAccessToken(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!user) return;
    loadTasks();
    loadOrders();
  }, [user, filters.status, filters.priority, filters.page]);

  async function loadTasks() {
    setTasksLoading(true);
    setTaskError('');
    try {
      const qs = new URLSearchParams({ page: String(filters.page), limit: '10' });
      if (filters.status) qs.set('status', filters.status);
      if (filters.priority) qs.set('priority', filters.priority);
      const res = await apiRequest(`/api/v1/tasks?${qs.toString()}`);
      setTasks(res.data);
      setMeta(res.meta);
    } catch (err) {
      setTaskError(err.message);
    } finally {
      setTasksLoading(false);
    }
  }

  async function loadOrders() {
    try {
      const res = await apiRequest('/api/v1/payments/orders');
      setOrders(res.data);
    } catch {
      // Non-blocking
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const endpoint = authMode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register';
      const payload =
        authMode === 'login'
          ? { email: authForm.email, password: authForm.password }
          : authForm;
      const res = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAccessToken(res.data.accessToken);
      setUser(res.data.user);
      setAuthForm({ name: '', email: '', password: '' });
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setUser(null);
      setTasks([]);
      setOrders([]);
    }
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    setTaskError('');
    try {
      await apiRequest('/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify(newTask),
      });
      setNewTask({ title: '', priority: 'MEDIUM' });
      await loadTasks();
    } catch (err) {
      setTaskError(err.message);
    }
  }

  async function handleCycleStatus(task) {
    const nextStatus =
      task.status === 'TODO' ? 'IN_PROGRESS' : task.status === 'IN_PROGRESS' ? 'DONE' : 'TODO';
    try {
      await apiRequest(`/api/v1/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadTasks();
    } catch (err) {
      setTaskError(err.message);
    }
  }

  async function handleDeleteTask(id) {
    try {
      await apiRequest(`/api/v1/tasks/${id}`, { method: 'DELETE' });
      await loadTasks();
    } catch (err) {
      setTaskError(err.message);
    }
  }

  async function handleUpgrade(planId) {
    setBillingBusy(true);
    setBillingMsg('');
    try {
      const res = await apiRequest('/api/v1/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({ planId }),
      });
      if (res.data.checkoutUrl) {
        window.location.href = res.data.checkoutUrl;
      }
    } catch (err) {
      setBillingMsg(err.message);
      setBillingBusy(false);
    }
  }

  async function handleRefund(orderId) {
    setBillingBusy(true);
    setBillingMsg('');
    try {
      await apiRequest(`/api/v1/payments/orders/${orderId}/refund`, { method: 'POST' });
      const me = await apiRequest('/api/v1/auth/me');
      setUser(me.data);
      await loadOrders();
      setBillingMsg('Order refunded and plan reverted to FREE.');
    } catch (err) {
      setBillingMsg(err.message);
    } finally {
      setBillingBusy(false);
    }
  }

  if (booting) {
    return <main className="container"><p className="muted">Restoring session...</p></main>;
  }

  if (!user) {
    return (
      <main className="container auth-wrap">
        <section className="card">
          <h1>TaskFlow</h1>
          <p className="muted">
            {authMode === 'login' ? 'Sign in to manage your tasks' : 'Create your free account (5 tasks included)'}
          </p>
          {authError && <div className="alert error" role="alert">{authError}</div>}
          <form onSubmit={handleAuthSubmit} className="stack">
            {authMode === 'register' && (
              <label>
                Name
                <input
                  required
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                  placeholder="Sicky Kumar"
                />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                required
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={8}
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                placeholder="Min 8 characters"
              />
            </label>
            <button type="submit" className="btn primary" disabled={authBusy}>
              {authBusy ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setAuthError('');
              setAuthMode(authMode === 'login' ? 'register' : 'login');
            }}
          >
            {authMode === 'login' ? 'Need an account? Register' : 'Already have an account? Sign in'}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="container">
      <header className="topbar">
        <div>
          <h1>TaskFlow</h1>
          <p className="muted">
            {user.name} · <span className="badge">{user.role}</span> ·{' '}
            <span className={`badge ${user.plan === 'PRO' ? 'pro' : ''}`}>{user.plan ?? 'FREE'}</span>
          </p>
        </div>
        <div className="row">
          {user.plan !== 'PRO' && (
            <button
              type="button"
              className="btn primary"
              disabled={billingBusy}
              onClick={() => handleUpgrade('PRO_MONTHLY')}
            >
              Upgrade to Pro ($9.99)
            </button>
          )}
          <button type="button" className="btn outline" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      {billingMsg && <div className="alert">{billingMsg}</div>}
      {taskError && <div className="alert error" role="alert">{taskError}</div>}

      <section className="card">
        <form onSubmit={handleCreateTask} className="row">
          <input
            className="grow"
            required
            maxLength={120}
            value={newTask.title}
            onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
            placeholder="Add a new task..."
          />
          <select
            value={newTask.priority}
            onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
          </select>
          <button type="submit" className="btn primary">Add Task</button>
        </form>

        <div className="row filters">
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
          >
            <option value="">All Statuses</option>
            <option value="TODO">TODO</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="DONE">DONE</option>
          </select>
          <select
            value={filters.priority}
            onChange={(e) => setFilters({ ...filters, priority: e.target.value, page: 1 })}
          >
            <option value="">All Priorities</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
          </select>
          <span className="muted">
            {user.plan === 'PRO' ? `${meta.total} tasks (Unlimited)` : `${meta.total} / 5 free tasks`}
          </span>
        </div>

        {tasksLoading ? (
          <p className="muted">Loading tasks...</p>
        ) : tasks.length === 0 ? (
          <p className="muted">No tasks yet. Add one above to get started.</p>
        ) : (
          <ul className="task-list">
            {tasks.map((task) => (
              <li key={task.id} className="task-item">
                <div>
                  <strong>{task.title}</strong>
                  <div className="muted small">
                    {task.status} · {task.priority}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn outline" onClick={() => handleCycleStatus(task)}>
                    Next Status
                  </button>
                  <button type="button" className="btn danger" onClick={() => handleDeleteTask(task.id)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {meta.totalPages > 1 && (
          <div className="row pagination">
            <button
              type="button"
              className="btn outline"
              disabled={!meta.hasPrev}
              onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
            >
              Prev
            </button>
            <span className="muted">Page {meta.page} of {meta.totalPages}</span>
            <button
              type="button"
              className="btn outline"
              disabled={!meta.hasNext}
              onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
            >
              Next
            </button>
          </div>
        )}
      </section>

      {orders.length > 0 && (
        <section className="card">
          <h2>Billing History</h2>
          <ul className="task-list">
            {orders.map((order) => (
              <li key={order.id} className="task-item">
                <div>
                  <strong>{order.planId}</strong> · ${(order.amount / 100).toFixed(2)}
                  <div className="muted small">Status: {order.status}</div>
                </div>
                {order.status === 'paid' && (
                  <button
                    type="button"
                    className="btn outline"
                    disabled={billingBusy}
                    onClick={() => handleRefund(order.id)}
                  >
                    Refund
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
