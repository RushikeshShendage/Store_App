import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDownUp, ArrowRight, BadgeCheck, Building2, ChevronDown, CircleUserRound, Eye, KeyRound, LayoutDashboard, LogOut, Plus, Search, ShieldCheck, Star, Store, Users, X } from 'lucide-react'
import './App.css'

type Role = 'SYSTEM_ADMIN' | 'NORMAL_USER' | 'STORE_OWNER'
type User = { id: string; name: string; email: string; address: string; role: Role; store_rating?: number }
type StoreRow = { id: string; name: string; email?: string; address: string; average_rating: number; rating_count: number; my_rating: number | null; owner_id?: string | null }
type Summary = { users: number; stores: number; ratings: number }
type OwnerRating = { id: string; name: string; email: string; score: number; updated_at: string }
type OwnerStore = { store_id: string; store_name: string; average_rating: number; rating_count: number }

const apiBase = import.meta.env.VITE_API_URL ?? ''
const roleLabels: Record<Role, string> = { SYSTEM_ADMIN: 'Administrator', NORMAL_USER: 'Customer', STORE_OWNER: 'Store owner' }
const todayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())

async function api<T>(path: string, token: string | null, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBase}/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong')
  return data as T
}

function Rating({ value, count }: { value: number; count?: number }) {
  return <span className="rating"><Star size={15} fill={value ? 'currentColor' : 'none'} /><strong>{value ? value.toFixed(1) : '—'}</strong>{count !== undefined && <small>{count} ratings</small>}</span>
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('storewise-token'))
  const [user, setUser] = useState<User | null>(null)
  const [view, setView] = useState('overview')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [showPassword, setShowPassword] = useState(false)
  const [modal, setModal] = useState<'user' | 'store' | 'password' | null>(null)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [summary, setSummary] = useState<Summary>({ users: 0, stores: 0, ratings: 0 })
  const [users, setUsers] = useState<User[]>([])
  const [stores, setStores] = useState<StoreRow[]>([])
  const [ownerStore, setOwnerStore] = useState<OwnerStore | null>(null)
  const [ownerRatings, setOwnerRatings] = useState<OwnerRating[]>([])
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [sort, setSort] = useState({ by: 'name', order: 'asc' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [authForm, setAuthForm] = useState({ name: '', email: '', address: '', password: '' })
  const [createForm, setCreateForm] = useState({ name: '', email: '', address: '', password: '', role: 'NORMAL_USER', ownerId: '' })
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' })

  useEffect(() => {
    if (!token) return
    api<{ user: User }>('/auth/me', token).then(({ user: account }) => setUser(account)).catch(() => {
      localStorage.removeItem('storewise-token'); setToken(null); setUser(null)
    })
  }, [token])

  useEffect(() => {
    if (!token || !user) return
    let active = true
    const handleError = (reason: Error) => { if (active) setError(reason.message) }
    if (user.role === 'SYSTEM_ADMIN') {
      api<{ summary: Summary }>('/admin/summary', token).then((data) => { if (active) setSummary(data.summary) }).catch(handleError)
      if (view === 'users') {
        const params = new URLSearchParams({ search: query, sortBy: sort.by, sortOrder: sort.order })
        if (roleFilter) params.set('role', roleFilter)
        api<{ users: User[] }>('/admin/users?' + params, token).then((data) => { if (active) setUsers(data.users) }).catch(handleError)
      }
      if (view === 'stores') {
        const params = new URLSearchParams({ search: query, sortBy: sort.by, sortOrder: sort.order })
        api<{ stores: StoreRow[] }>('/admin/stores?' + params, token).then((data) => { if (active) setStores(data.stores) }).catch(handleError)
      }
    } else if (user.role === 'NORMAL_USER') {
      const params = new URLSearchParams({ search: query, sortBy: sort.by, sortOrder: sort.order })
      api<{ stores: StoreRow[] }>('/stores?' + params, token).then((data) => { if (active) setStores(data.stores) }).catch(handleError)
    } else {
      api<{ store: OwnerStore; ratings: OwnerRating[] }>('/owner/dashboard', token)
        .then((data) => { if (active) { setOwnerStore(data.store); setOwnerRatings(data.ratings) } })
        .catch(handleError)
    }
    return () => { active = false }
  }, [token, user, view, query, roleFilter, sort, refreshKey])

  async function submitAuth(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const path = authMode === 'login' ? '/auth/login' : '/auth/register'
      const result = await api<{ user: User; token: string }>(path, null, { method: 'POST', body: JSON.stringify(authForm) })
      localStorage.setItem('storewise-token', result.token); setToken(result.token); setUser(result.user)
    } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }

  async function submitRating(storeId: string, score: number) {
    setError('')
    try { await api(`/stores/${storeId}/rating`, token, { method: 'PUT', body: JSON.stringify({ score }) }); setNotice('Your rating has been saved'); setRefreshKey((key) => key + 1) }
    catch (reason) { setError((reason as Error).message) }
  }

  async function submitCreate(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true)
    try {
      const isStore = modal === 'store'
      const body = isStore ? { name: createForm.name, email: createForm.email, address: createForm.address, ownerId: createForm.ownerId || null } : { name: createForm.name, email: createForm.email, address: createForm.address, password: createForm.password, role: createForm.role }
      await api(isStore ? '/admin/stores' : '/admin/users', token, { method: 'POST', body: JSON.stringify(body) })
      setModal(null); setNotice(isStore ? 'Store added' : 'User added'); setCreateForm({ name: '', email: '', address: '', password: '', role: 'NORMAL_USER', ownerId: '' })
      setRefreshKey((key) => key + 1)
    } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await api('/auth/password', token, { method: 'PATCH', body: JSON.stringify(passwordForm) }); setModal(null); setPasswordForm({ currentPassword: '', newPassword: '' }); setNotice('Password updated') }
    catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }

  async function openUserDetails(userId: string) {
    setSelectedUser(null)
    setDetailsLoading(true)
    setError('')
    try {
      const result = await api<{ user: User }>(`/admin/users/${userId}`, token)
      setSelectedUser(result.user)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setDetailsLoading(false)
    }
  }

  function signOut() { localStorage.removeItem('storewise-token'); setToken(null); setUser(null); setView('overview') }
  function sortBy(field: string) { setSort((current) => ({ by: field, order: current.by === field && current.order === 'asc' ? 'desc' : 'asc' })) }

  if (!user) return <main className="auth-page">
    <aside className="auth-aside"><a className="brand brand-inverse" href="#home"><span className="brand-icon"><Store size={20} /></span>storewise</a><div className="auth-message"><span className="eyebrow">A better way to choose</span><h1>Good stores earn<br />good stories.</h1><p>Real ratings from real customers. Find the places worth coming back to.</p><div className="auth-proof"><div className="proof-stars"><Star /><Star /><Star /><Star /><Star /></div><span>Trusted opinions, one community.</span></div></div><div className="auth-bottom">Storewise <span>·</span> Community ratings platform</div></aside>
    <section className="auth-main"><div className="auth-form-wrap"><div className="auth-top"><span>WELCOME TO STOREWISE</span><span className="auth-top-mark"><ShieldCheck size={16} /> Secure access</span></div><h2>{authMode === 'login' ? 'Sign in to your account' : 'Create your account'}</h2><p className="muted">{authMode === 'login' ? 'Your store community is waiting.' : 'Join the community and share your experience.'}</p>
      {error && <div className="alert alert-error">{error}</div>}
      <form className="form-stack" onSubmit={submitAuth}>
        {authMode === 'signup' && <><label>Full name<input required minLength={20} maxLength={60} value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} placeholder="At least 20 characters" /></label><label>Address<input required maxLength={400} value={authForm.address} onChange={(event) => setAuthForm({ ...authForm, address: event.target.value })} placeholder="Street, city, postal code" /></label></>}
        <label>Email address<input required type="email" maxLength={254} autoComplete="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} placeholder="you@example.com" /></label>
        <label>Password<div className="password-field"><input required type={showPassword ? 'text' : 'password'} minLength={8} maxLength={16} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} placeholder={authMode === 'login' ? 'Enter your password' : '8–16 characters, uppercase + symbol'} /><button type="button" className="text-button reveal" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>
        <button className="button button-primary button-wide" disabled={busy}>{busy ? 'Please wait…' : authMode === 'login' ? <>Sign in <ArrowRight size={17} /></> : <>Create account <ArrowRight size={17} /></>}</button>
      </form><p className="auth-switch">{authMode === 'login' ? 'New to Storewise?' : 'Already have an account?'} <button className="text-button" onClick={() => { setAuthMode(authMode === 'login' ? 'signup' : 'login'); setError('') }}>{authMode === 'login' ? 'Create account' : 'Sign in'}</button></p>
    </div></section>
  </main>

  const isAdmin = user.role === 'SYSTEM_ADMIN'
  const isOwner = user.role === 'STORE_OWNER'
  const title = view === 'users' ? 'People' : view === 'stores' ? 'Stores' : view === 'password' ? 'Account settings' : isOwner ? 'Your store' : isAdmin ? 'Overview' : 'Discover stores'
  const visibleOwnerRatings = ownerRatings.filter((rating) => `${rating.name} ${rating.email}`.toLowerCase().includes(query.toLowerCase())).sort((left, right) => {
    if (sort.by === 'updated_at') {
      const comparison = new Date(left.updated_at).getTime() - new Date(right.updated_at).getTime()
      return sort.order === 'asc' ? comparison : -comparison
    }
    const leftValue = sort.by === 'email' ? left.email : sort.by === 'score' ? left.score : left.name
    const rightValue = sort.by === 'email' ? right.email : sort.by === 'score' ? right.score : right.name
    const comparison = typeof leftValue === 'number' && typeof rightValue === 'number' ? leftValue - rightValue : String(leftValue).localeCompare(String(rightValue))
    return sort.order === 'asc' ? comparison : -comparison
  })
  return <div className="app-shell">
    <aside className="sidebar"><a href="#home" className="brand"><span className="brand-icon"><Store size={19} /></span>storewise</a><div className="workspace-label">WORKSPACE</div><nav className="side-nav">
      {(isAdmin ? [{ key: 'overview', label: 'Overview', icon: LayoutDashboard }, { key: 'stores', label: 'Stores', icon: Building2 }, { key: 'users', label: 'People', icon: Users }] : isOwner ? [{ key: 'overview', label: 'Your store', icon: LayoutDashboard }] : [{ key: 'overview', label: 'Discover stores', icon: Search }]).map((item) => <button key={item.key} className={`nav-item ${view === item.key ? 'active' : ''}`} onClick={() => { setView(item.key); setQuery(''); setError('') }}><item.icon size={18} /><span>{item.label}</span>{view === item.key && <span className="nav-active" />}</button>)}
    </nav><div className="sidebar-bottom"><div className="side-divider" /><button className="nav-item" onClick={() => setModal('password')}><KeyRound size={18} /><span>Change password</span></button><button className="nav-item" onClick={signOut}><LogOut size={18} /><span>Sign out</span></button><div className="profile"><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="profile-info"><strong>{user.name}</strong><span>{roleLabels[user.role]}</span></div><ChevronDown size={16} className="profile-chevron" /></div></div></aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{title}</strong></div><div className="topbar-right"><span className="topbar-date">{todayLabel}</span><span className="topbar-avatar">{user.name.slice(0, 1).toUpperCase()}</span></div></header>
      <div className="content-wrap"><div className="page-heading"><div><div className="eyebrow">{isAdmin ? 'PLATFORM MANAGEMENT' : isOwner ? 'STORE PERFORMANCE' : 'THE NEIGHBORHOOD GUIDE'}</div><h1>{title}</h1><p>{isAdmin ? 'A clear view of your store community.' : isOwner ? 'Keep track of what customers are saying.' : 'Find your next favorite place.'}</p></div>{isAdmin && view !== 'overview' && <button className="button button-primary" onClick={() => { setModal(view === 'users' ? 'user' : 'store'); setError(''); if (view === 'stores') api<{ users: User[] }>('/admin/users?role=STORE_OWNER', token).then((data) => setUsers(data.users)).catch((reason: Error) => setError(reason.message)) }}><Plus size={17} /> Add {view === 'users' ? 'person' : 'store'}</button>}</div>
        {error && <div className="alert alert-error">{error}<button className="icon-button" onClick={() => setError('')} aria-label="Dismiss"><X size={15} /></button></div>}{notice && <div className="alert alert-success"><BadgeCheck size={16} />{notice}<button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} /></button></div>}
        {isAdmin && view === 'overview' && <><div className="stat-grid"><Stat icon={<Users />} label="Registered users" value={summary.users} tone="coral" note="Across all account types" /><Stat icon={<Building2 />} label="Registered stores" value={summary.stores} tone="green" note="Listed on the platform" /><Stat icon={<Star />} label="Ratings submitted" value={summary.ratings} tone="yellow" note="Community contributions" /></div><section className="overview-band"><div><span className="band-mark"><ShieldCheck size={19} /></span><div><h3>Platform at a glance</h3><p>Manage people and places from your workspace.</p></div></div><div className="quick-actions"><button onClick={() => setView('users')}>Manage people <ArrowRight size={15} /></button><button onClick={() => setView('stores')}>Browse stores <ArrowRight size={15} /></button></div></section><div className="section-heading"><div><h2>Platform health</h2><p>Your community, in numbers</p></div><span className="live-tag"><span /> LIVE</span></div><div className="health-strip"><div><span>Average ratings per store</span><strong>{summary.stores ? (summary.ratings / summary.stores).toFixed(1) : '0.0'}</strong></div><div><span>Community participation</span><strong>{summary.users ? `${Math.min(100, Math.round(summary.ratings / summary.users * 100))}%` : '0%'}</strong></div><div><span>Platform status</span><strong className="status-ok"><span /> Operational</strong></div></div></>}
        {isAdmin && view === 'users' && <DataTable title="People directory" description="Search and manage platform accounts." search={query} setSearch={setQuery} roleFilter={roleFilter} setRoleFilter={setRoleFilter} count={users.length}><table><thead><tr><th><SortButton label="Name" field="name" sort={sort} action={sortBy} /></th><th><SortButton label="Email" field="email" sort={sort} action={sortBy} /></th><th><SortButton label="Address" field="address" sort={sort} action={sortBy} /></th><th><SortButton label="Role" field="role" sort={sort} action={sortBy} /></th><th>Store rating</th></tr></thead><tbody>{users.map((person) => <tr key={person.id}><td><div className="person-cell"><span className="table-avatar">{person.name.charAt(0)}</span><strong>{person.name}</strong><button className="icon-button eye-button" onClick={() => openUserDetails(person.id)} aria-label={`View details for ${person.name}`}><Eye size={16} /></button></div></td><td>{person.email}</td><td className="address-cell">{person.address}</td><td><RoleTag role={person.role} /></td><td>{person.role === 'STORE_OWNER' ? <Rating value={person.store_rating ?? 0} /> : <span className="empty-value">—</span>}</td></tr>)}</tbody></table>{users.length === 0 && <EmptyState label="No people match this search." />}</DataTable>}
        {isAdmin && view === 'stores' && <DataTable title="Store directory" description="Every place listed in your community." search={query} setSearch={setQuery} roleFilter="" setRoleFilter={() => {}} count={stores.length} hideRole><table><thead><tr><th><SortButton label="Store name" field="name" sort={sort} action={sortBy} /></th><th><SortButton label="Email" field="email" sort={sort} action={sortBy} /></th><th><SortButton label="Address" field="address" sort={sort} action={sortBy} /></th><th><SortButton label="Rating" field="rating" sort={sort} action={sortBy} /></th><th>Reviews</th></tr></thead><tbody>{stores.map((place) => <tr key={place.id}><td><div className="person-cell"><span className="store-table-icon"><Store size={16} /></span><strong>{place.name}</strong></div></td><td>{place.email}</td><td className="address-cell">{place.address}</td><td><Rating value={place.average_rating} /></td><td>{place.rating_count}</td></tr>)}</tbody></table>{stores.length === 0 && <EmptyState label="No stores match this search." />}</DataTable>}
        {!isAdmin && !isOwner && <><div className="search-bar"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by store name or address" /><kbd>⌘ K</kbd></div><div className="result-line"><span>{stores.length} {stores.length === 1 ? 'place' : 'places'} to explore</span><label className="store-sort-label">Sort by <select className="store-sort" value={`${sort.by}:${sort.order}`} onChange={(event) => { const [by, order] = event.target.value.split(':'); setSort({ by, order }) }}><option value="name:asc">Name, A–Z</option><option value="name:desc">Name, Z–A</option><option value="rating:desc">Rating, high to low</option><option value="rating:asc">Rating, low to high</option></select></label></div><div className="store-list">{stores.map((place, index) => <article className="store-row" key={place.id}><div className={`store-monogram monogram-${index % 4}`}><Store size={22} /></div><div className="store-info"><div className="store-title"><h3>{place.name}</h3><span className="verified"><BadgeCheck size={14} /> Listed</span></div><p><Building2 size={14} /> {place.address}</p><div className="store-meta"><Rating value={place.average_rating} count={place.rating_count} /><span className="meta-divider" /><span>{place.rating_count ? 'Community rated' : 'Be the first to rate'}</span></div></div><div className="rate-control"><span>Your rating</span><div className="star-picker" aria-label={`Your rating: ${place.my_rating ?? 'not rated'}`} >{[1, 2, 3, 4, 5].map((score) => <button key={score} className={place.my_rating && score <= place.my_rating ? 'chosen' : ''} title={`Rate ${score} out of 5`} onClick={() => submitRating(place.id, score)}><Star size={19} fill={place.my_rating && score <= place.my_rating ? 'currentColor' : 'none'} /></button>)}</div><small>{place.my_rating ? 'Update your rating' : 'Tap to rate'}</small></div></article>)}{stores.length === 0 && <EmptyState label="No stores found. Try another name or address." />}</div></>}
        {isOwner && <><div className="owner-summary"><div className="owner-intro"><span className="owner-icon"><Store size={22} /></span><div><span className="eyebrow">YOUR BUSINESS</span><h2>{ownerStore?.store_name ?? 'Store dashboard'}</h2><p>Customer feedback at a glance</p></div></div><div className="owner-metrics"><div><span>AVERAGE RATING</span><strong className="owner-score"><Star size={25} fill="currentColor" /> {ownerStore?.average_rating.toFixed(1) ?? '0.0'}<small> / 5</small></strong></div><div><span>TOTAL REVIEWS</span><strong>{ownerStore?.rating_count ?? 0}</strong></div></div></div><DataTable title="Customer ratings" description="Recent ratings and the customers who left them." search={query} setSearch={setQuery} roleFilter="" setRoleFilter={() => {}} count={visibleOwnerRatings.length} hideRole><table><thead><tr><th><SortButton label="Customer" field="name" sort={sort} action={sortBy} /></th><th><SortButton label="Email" field="email" sort={sort} action={sortBy} /></th><th><SortButton label="Rating" field="score" sort={sort} action={sortBy} /></th><th><SortButton label="Submitted" field="updated_at" sort={sort} action={sortBy} /></th></tr></thead><tbody>{visibleOwnerRatings.map((rating) => <tr key={rating.id}><td><div className="person-cell"><span className="table-avatar">{rating.name.charAt(0)}</span><strong>{rating.name}</strong></div></td><td>{rating.email}</td><td><Rating value={rating.score} /></td><td>{new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(rating.updated_at))}</td></tr>)}</tbody></table>{visibleOwnerRatings.length === 0 && <EmptyState label="No ratings match this search." />}</DataTable></>}
        <footer className="page-footer"><span>Storewise <span className="footer-dot">·</span> Community first</span><span>Signed in as <strong>{user.email}</strong></span></footer>
      </div>
    </main>
    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setError('') } }}><section className="modal"><header><div><span className="eyebrow">{modal === 'password' ? 'SECURITY' : 'PLATFORM MANAGEMENT'}</span><h2>{modal === 'password' ? 'Change password' : modal === 'user' ? 'Add a person' : 'Add a store'}</h2></div><button className="icon-button modal-close" onClick={() => { setModal(null); setError('') }} aria-label="Close"><X size={18} /></button></header>
      {error && <div className="alert alert-error">{error}</div>}
      {modal === 'password' ? <form className="form-stack" onSubmit={submitPassword}><label>Current password<input required type="password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} /></label><label>New password<input required type="password" minLength={8} maxLength={16} value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} placeholder="8–16 characters, uppercase + symbol" /></label><button className="button button-primary button-wide" disabled={busy}>Update password <ArrowRight size={16} /></button></form> : <form className="form-stack" onSubmit={submitCreate}><label>{modal === 'store' ? 'Store name' : 'Full name'}<input required minLength={modal === 'user' ? 20 : 1} maxLength={60} value={createForm.name} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })} /></label><label>Email address<input required type="email" maxLength={254} value={createForm.email} onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })} /></label><label>Address<textarea required maxLength={400} rows={2} value={createForm.address} onChange={(event) => setCreateForm({ ...createForm, address: event.target.value })} /></label>{modal === 'user' ? <><label>Account role<select value={createForm.role} onChange={(event) => setCreateForm({ ...createForm, role: event.target.value })}><option value="NORMAL_USER">Customer</option><option value="SYSTEM_ADMIN">Administrator</option><option value="STORE_OWNER">Store owner</option></select></label><label>Temporary password<input required type="password" minLength={8} maxLength={16} value={createForm.password} onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })} placeholder="8–16 characters, uppercase + symbol" /></label></> : <label>Store owner<select value={createForm.ownerId} onChange={(event) => setCreateForm({ ...createForm, ownerId: event.target.value })}><option value="">No owner assigned</option>{users.filter((person) => person.role === 'STORE_OWNER').map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}<button className="button button-primary button-wide" disabled={busy}>{busy ? 'Saving…' : modal === 'user' ? 'Add person' : 'Add store'} <ArrowRight size={16} /></button></form>}
    </section></div>}
    {(detailsLoading || selectedUser) && <UserDetailsModal user={selectedUser} loading={detailsLoading} close={() => setSelectedUser(null)} />}
  </div>
}

function Stat({ icon, label, value, tone, note }: { icon: ReactNode; label: string; value: number; tone: string; note: string }) {
  return <article className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><span className="stat-label">{label}</span><strong className="stat-value">{value.toLocaleString()}</strong><span className="stat-note">{note}</span></article>
}

function SortButton({ label, field, sort, action }: { label: string; field: string; sort: { by: string; order: string }; action: (field: string) => void }) {
  return <button className="sort-button" onClick={() => action(field)}>{label}<ArrowDownUp size={13} className={sort.by === field ? 'sort-selected' : ''} /></button>
}

function RoleTag({ role }: { role: Role }) {
  return <span className={`role-tag role-${role.toLowerCase()}`}>{role === 'SYSTEM_ADMIN' ? <ShieldCheck size={13} /> : role === 'STORE_OWNER' ? <Store size={13} /> : <CircleUserRound size={13} />}{roleLabels[role]}</span>
}

function DataTable({ title, description, search, setSearch, roleFilter, setRoleFilter, count, hideRole, children }: { title: string; description: string; search: string; setSearch: (value: string) => void; roleFilter: string; setRoleFilter: (value: string) => void; count: number; hideRole?: boolean; children: ReactNode }) {
  return <section className="data-panel"><div className="panel-heading"><div><h2>{title}</h2><p>{description}</p></div><span className="record-count">{count} records</span></div><div className="table-toolbar"><label className="table-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter by name, email or address" /></label>{!hideRole && <select className="filter-select" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="">All roles</option><option value="NORMAL_USER">Customers</option><option value="STORE_OWNER">Store owners</option><option value="SYSTEM_ADMIN">Administrators</option></select>}</div><div className="table-scroll">{children}</div></section>
}

function EmptyState({ label }: { label: string }) { return <div className="empty-state"><span><Search size={20} /></span><p>{label}</p></div> }

function UserDetailsModal({ user, loading, close }: { user: User | null; loading: boolean; close: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}><section className="modal details-modal" role="dialog" aria-modal="true" aria-labelledby="user-details-title"><header><div><span className="eyebrow">ACCOUNT RECORD</span><h2 id="user-details-title">User details</h2></div><button className="icon-button modal-close" onClick={close} aria-label="Close"><X size={18} /></button></header>{loading || !user ? <div className="details-loading">Loading user details…</div> : <dl className="details-list"><div><dt>Name</dt><dd>{user.name}</dd></div><div><dt>Email</dt><dd>{user.email}</dd></div><div><dt>Address</dt><dd>{user.address}</dd></div><div><dt>Role</dt><dd><RoleTag role={user.role} /></dd></div>{user.role === 'STORE_OWNER' && <div><dt>Store rating</dt><dd><Rating value={user.store_rating ?? 0} /></dd></div>}</dl>}</section></div>
}

export default App
