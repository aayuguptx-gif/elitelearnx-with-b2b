import React, { useState, useEffect } from 'react';
import ThemeToggle from './ThemeToggle';
import { openAuthenticatedNoteDownload } from '../utils/noteDownload';
import { 
  Settings, 
  Users, 
  CreditCard, 
  Tag, 
  Award, 
  Mail, 
  Database, 
  Grid, 
  TrendingUp, 
  UserCheck, 
  UserMinus, 
  Check, 
  Plus, 
  Minus, 
  Trash2, 
  FileText, 
  Filter, 
  Calendar, 
  CheckCircle, 
  AlertCircle, 
  Eye, 
  XCircle, 
  RefreshCw, 
  Search, 
  BookOpen, 
  HelpCircle, 
  Network, 
  Layers, 
  ChevronDown, 
  ChevronUp, 
  Play, 
  Sparkles, 
  Clock, 
  ShieldAlert, 
  Trophy, 
  Percent, 
  Save, 
  DollarSign, 
  Building2, 
  ExternalLink,
  ShieldCheck,
  Shield,
  GraduationCap,
  User as UserIcon,
  Lock,
  Unlock,
  Sliders,
  BadgeCheck,
  X,
  Flame,
  Zap,
  Coins,
  Activity,
  Cpu,
  Video,
  Music,
  Mic,
  Edit3,
  Link2,
  LayoutDashboard,
  ArrowUpRight,
  Wallet,
  Loader2,
  Upload,
  Type,
  Image as ImageIcon
} from 'lucide-react';
import { User, Plan, Coupon, SmtpConfig, ApiConfig, CmsContent } from '../types';
import { validateStrongPassword, STRONG_PASSWORD_HINT } from '../utils/validation';
import { DEFAULT_CMS_CONTENT, updateFaviconInDom } from '../context/SiteConfigContext';
import { BRAND_COLOR_PRESETS } from '../utils/brandTheme';

interface AdminPanelViewProps {
  user?: User;
  onNavigate?: (page: string) => void;
}

export default function AdminPanelView({ user, onNavigate }: AdminPanelViewProps) {
  useEffect(() => {
    console.log('[ADMIN PANEL RENDER]');
  }, []);

  const isReadOnly = user?.accessLevel === 'read_only';

  // Navigation tabs
  const [adminTab, setAdminTab] = useState<'overview' | 'institutes' | 'users' | 'content' | 'ledger' | 'audit' | 'coupons' | 'plans' | 'config' | 'cms'>('overview');

  // B2B Institutes Platform Management State
  const [b2bMetrics, setB2bMetrics] = useState({
    totalInstitutes: 0,
    activeInstitutes: 0,
    pendingInstitutes: 0,
    suspendedInstitutes: 0,
    rejectedInstitutes: 0,
    totalStudents: 0,
    totalTeachers: 0,
    totalBatches: 0,
    totalWalletPoolInr: 0,
    totalRevenueCollectedInr: 0
  });
  const [institutesList, setInstitutesList] = useState<any[]>([]);
  const [loadingInstitutes, setLoadingInstitutes] = useState(false);
  const [instituteSearch, setInstituteSearch] = useState('');
  const [instituteStatusFilter, setInstituteStatusFilter] = useState<'all' | 'pending' | 'approved' | 'suspended' | 'rejected' | 'verified'>('all');

  // Selected Institute Management Drawer & Tabs
  const [selectedInstitute, setSelectedInstitute] = useState<any | null>(null);
  const [instManageTab, setInstManageTab] = useState<'overview' | 'pricing' | 'features' | 'members' | 'danger'>('overview');
  const [instMembers, setInstMembers] = useState<any[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Management Form states
  const [editPriceRate, setEditPriceRate] = useState<number>(200);
  const [editBillingBasis, setEditBillingBasis] = useState<'active_enrolled' | 'all_enrolled'>('active_enrolled');
  const [editOverdraftLimit, setEditOverdraftLimit] = useState<number>(0);
  const [editMinBatchThreshold, setEditMinBatchThreshold] = useState<number | ''>('');
  const [editAllowStudentB2c, setEditAllowStudentB2c] = useState<boolean>(false);
  const [editFeatureFlags, setEditFeatureFlags] = useState<any>({
    enableAiNotes: true,
    enableHandwrittenNotes: true,
    enableTestMaker: true,
    enableMasterQuiz: true,
    enableMindMaps: true,
    enableFlashcards: true,
    removeWatermark: false
  });
  const [savingInstConfig, setSavingInstConfig] = useState(false);

  // Wallet adjustment states
  const [walletAdjAmount, setWalletAdjAmount] = useState<number>(1000);
  const [walletAdjType, setWalletAdjType] = useState<'credit' | 'debit'>('credit');
  const [walletAdjReason, setWalletAdjReason] = useState<string>('Promotional Platform Bonus');
  const [walletAdjLoading, setWalletAdjLoading] = useState(false);

  // Password reset state
  const [newDirectorPass, setNewDirectorPass] = useState<string>('');
  const [resetPassLoading, setResetPassLoading] = useState(false);
  
  // Existing stats metrics from back-compatibility API
  const [metrics, setMetrics] = useState({ totalUsers: 0, activeUsers: 0, revenue: 0, notesGenerated: 0, apiUsage: 0 });
  
  // Custom Phase 1 Rich Metrics State
  const [richMetrics, setRichMetrics] = useState({
    totalUsers: 0,
    newUsersToday: 0,
    totalNotes: 0,
    totalQuizzes: 0,
    totalMindMaps: 0,
    totalFlashcardSets: 0,
    publicSharedNotes: 0,
    totalCreditsUsed: 0,
    totalCreditsRemaining: 0,
    totalLedgerEntries: 0,
    gamTotalXp: 0,
    gamLongestStreak: 0,
    gamTotalCreditsRewarded: 0,
    gamTotalBadgesIssued: 0,
    leaderboard: [] as any[]
  });

  const [loadingMetrics, setLoadingMetrics] = useState(false);
  
  // Users lists
  const [usersList, setUsersList] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  
  // Inline adjustments state
  const [creditChangeVal, setCreditChangeVal] = useState<number>(0);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  // Dynamic Role & Permissions Management state
  const [roleModalUser, setRoleModalUser] = useState<any | null>(null);
  const [selectedRoleType, setSelectedRoleType] = useState<'super_admin' | 'institute_admin' | 'normal_user'>('normal_user');
  const [selectedInstituteId, setSelectedInstituteId] = useState<string>('');
  const [selectedAccessLevel, setSelectedAccessLevel] = useState<'full_access' | 'read_only'>('full_access');
  const [savingRole, setSavingRole] = useState(false);
  const [roleActionMessage, setRoleActionMessage] = useState<string | null>(null);

  const openRoleModal = (u: any) => {
    setRoleModalUser(u);
    setRoleActionMessage(null);
    if (u.roleType === 'super_admin' || u.role === 'admin') {
      setSelectedRoleType('super_admin');
      setSelectedAccessLevel(u.accessLevel === 'read_only' ? 'read_only' : 'full_access');
      setSelectedInstituteId('');
    } else if (u.roleType === 'institute_admin') {
      setSelectedRoleType('institute_admin');
      const matchingInst = institutesList.find(i => i.name === u.affiliation || i.id === u.instituteId);
      setSelectedInstituteId(matchingInst?.id || (institutesList[0]?.id || ''));
    } else {
      setSelectedRoleType('normal_user');
      setSelectedInstituteId('');
    }
  };

  const handleSaveRoleAssignment = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Role assignments and modifications are disabled.");
      return;
    }
    if (!roleModalUser) return;
    setSavingRole(true);
    setRoleActionMessage(null);
    try {
      const token = localStorage.getItem('token') || (user ? user.id : '');
      const res = await fetch('/api/admin/users/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'assign-role',
          targetUserId: roleModalUser.id,
          newRoleType: selectedRoleType,
          instituteId: selectedRoleType === 'institute_admin' ? selectedInstituteId : undefined,
          accessLevel: selectedRoleType === 'super_admin' ? selectedAccessLevel : undefined
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update user role.');
      }

      setRoleActionMessage(`✓ ${data.message}`);
      await fetchUsersList();
      setTimeout(() => {
        setRoleModalUser(null);
        setRoleActionMessage(null);
      }, 1000);
    } catch (err: any) {
      alert(err.message || 'Error updating user role');
    } finally {
      setSavingRole(false);
    }
  };

  // Content management lists
  const [contentLists, setContentLists] = useState<{
    notes: any[];
    quizzes: any[];
    mindmaps: any[];
    flashcards: any[];
    publicShares: any[];
  }>({ notes: [], quizzes: [], mindmaps: [], flashcards: [], publicShares: [] });
  const [contentTab, setContentTab] = useState<'notes' | 'quizzes' | 'mindmaps' | 'flashcards' | 'publicShares'>('notes');
  const [loadingContent, setLoadingContent] = useState(false);
  const [contentSearch, setContentSearch] = useState('');

  // Credit ledger list
  const [ledgerList, setLedgerList] = useState<any[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerFeatureFilter, setLedgerFeatureFilter] = useState('all');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all');
  const [ledgerStartDate, setLedgerStartDate] = useState('');
  const [ledgerEndDate, setLedgerEndDate] = useState('');

  // Existing states
  const [userList, setUserList] = useState<User[]>([]); // for backwards-compatibility
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);

  // Configs
  const [smtp, setSmtp] = useState<SmtpConfig>({ host: '', port: 587, username: '', senderName: '', senderEmail: '' });
  const [api, setApi] = useState<ApiConfig>({ geminiKey: '', useCustomKey: false });
  const [cms, setCms] = useState<CmsContent>({ ...DEFAULT_CMS_CONTENT });
  const [cmsSubTab, setCmsSubTab] = useState<'branding' | 'seo' | 'content' | 'images'>('branding');
  const [geminiKeys, setGeminiKeys] = useState<any[]>([]);

  // Dynamic Rules & System Costs
  const [systemRules, setSystemRules] = useState({
    noteGenerationCost: 1,
    pdfExportCost: 0,
    handwrittenNoteCost: 1,
    quizGenerationCost: 1,
    mindMapCost: 2,
    flashcardCost: 1,
    aiTeacherCost: 1,
    summaryAuditCost: 1,
    ytCredits30: 1,
    ytCredits60: 2,
    ytCredits90: 3,
    ytCredits120: 4,
    audioCredits30: 1,
    audioCredits60: 2,
    audioCredits90: 3,
    audioCredits120: 4,
    recCredits30: 1,
    recCredits60: 2,
    recCredits90: 3,
    recCredits120: 4
  });

  // Add key form states
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [newKeyEnabled, setNewKeyEnabled] = useState(true);

  // Status logs
  const [actionMsg, setActionMsg] = useState('');
  const [newCoupon, setNewCoupon] = useState({ code: '', discountType: 'percentage' as 'percentage' | 'fixed', discountValue: 10, expiryDate: '2027-12-31', usageLimit: 100 });
  const [globalBatchMinStudents, setGlobalBatchMinStudents] = useState<number>(20);
  const [savingBatchSettings, setSavingBatchSettings] = useState<boolean>(false);
  const [globalStudentRate, setGlobalStudentRate] = useState<number>(200);
  const [savingPricingSettings, setSavingPricingSettings] = useState<boolean>(false);
  const [platformInstitutes, setPlatformInstitutes] = useState<any[]>([]);
  const [editingInstThresholdId, setEditingInstThresholdId] = useState<string | null>(null);
  const [editingInstThresholdVal, setEditingInstThresholdVal] = useState<number>(20);
  const [editingBatchThresholdId, setEditingBatchThresholdId] = useState<string | null>(null);
  const [editingBatchThresholdVal, setEditingBatchThresholdVal] = useState<number>(20);
  const [selectedInstIdForBatches, setSelectedInstIdForBatches] = useState<string | null>(null);

  // Admin Audit Logs state
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditTotal, setAuditTotal] = useState<number>(0);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditSource, setAuditSource] = useState<'supabase' | 'memory_fallback'>('supabase');
  const [auditMigrationPending, setAuditMigrationPending] = useState<boolean>(false);
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [auditMethodFilter, setAuditMethodFilter] = useState<string>('all');
  const [auditOffset, setAuditOffset] = useState<number>(0);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminMetrics();
    fetchUserProfiles();
    fetchSystemConfigurations();
    fetchInstitutesList();
    
    if (adminTab === 'overview') {
      fetchAdminMetrics();
      fetchInstitutesList();
    } else if (adminTab === 'institutes') {
      fetchInstitutesList();
      fetchBatchSettingsAndInstitutes();
    } else if (adminTab === 'users') {
      fetchUsersList();
    } else if (adminTab === 'content') {
      fetchContentLists();
    } else if (adminTab === 'ledger') {
      fetchLedgerList();
    } else if (adminTab === 'audit') {
      fetchAuditLogs(0);
    } else if (adminTab === 'config') {
      fetchBatchSettingsAndInstitutes();
    }
  }, [adminTab]);

  const fetchInstitutesList = async () => {
    setLoadingInstitutes(true);
    try {
      const response = await fetch('/api/platform/institutes', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}` }
      });
      if (response.ok) {
        const data = await response.json();
        if (typeof data.defaultMinStudentsToActivateBatch === 'number') {
          setGlobalBatchMinStudents(data.defaultMinStudentsToActivateBatch);
        }
        if (data.metrics) setB2bMetrics(data.metrics);
        if (data.institutes) setInstitutesList(data.institutes);
      }
    } catch (e) {
      console.error('Failed to fetch platform institutes:', e);
    } finally {
      setLoadingInstitutes(false);
    }
  };

  const fetchInstituteMembers = async (instId: string) => {
    setLoadingMembers(true);
    try {
      const res = await fetch(`/api/platform/institutes/${instId}/members`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}` }
      });
      if (res.ok) {
        const data = await res.json();
        setInstMembers(data.members || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleOpenInstituteManage = (inst: any) => {
    setSelectedInstitute(inst);
    setEditPriceRate(inst.pricing?.pricePerStudentPerMonthInr ?? 200);
    setEditBillingBasis(inst.pricing?.billingBasis || 'active_enrolled');
    setEditOverdraftLimit(inst.overdraftLimitInr ?? 0);
    setEditMinBatchThreshold(
      inst.customMinStudentsToActivateBatch !== null && inst.customMinStudentsToActivateBatch !== undefined
        ? Number(inst.customMinStudentsToActivateBatch)
        : ''
    );
    setEditAllowStudentB2c(Boolean(inst.pricing?.allowStudentB2cGeneration));
    setEditFeatureFlags({
      enableAiNotes: inst.featureFlags?.enableAiNotes ?? true,
      enableHandwrittenNotes: inst.featureFlags?.enableHandwrittenNotes ?? true,
      enableTestMaker: inst.featureFlags?.enableTestMaker ?? true,
      enableMasterQuiz: inst.featureFlags?.enableMasterQuiz ?? true,
      enableMindMaps: inst.featureFlags?.enableMindMaps ?? true,
      enableFlashcards: inst.featureFlags?.enableFlashcards ?? true,
      removeWatermark: Boolean(inst.featureFlags?.removeWatermark)
    });
    setInstManageTab('overview');
    fetchInstituteMembers(inst.id);
  };

  const handleSaveInstituteConfig = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Institute modifications are disabled.");
      return;
    }
    if (!selectedInstitute) return;
    setSavingInstConfig(true);
    try {
      const res = await fetch(`/api/platform/institutes/${selectedInstitute.id}/update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({
          name: selectedInstitute.name,
          code: selectedInstitute.code,
          status: selectedInstitute.status,
          isVerified: selectedInstitute.isVerified,
          pricePerStudentPerMonthInr: editPriceRate,
          billingBasis: editBillingBasis,
          overdraftLimitInr: editOverdraftLimit,
          minStudentsToActivateBatch: editMinBatchThreshold === '' ? null : Math.max(1, Number(editMinBatchThreshold)),
          applyToExistingBatches: true,
          allowStudentB2cGeneration: editAllowStudentB2c,
          featureFlags: editFeatureFlags
        })
      });
      const data = await res.json();
      if (data.success) {
        alert('✓ Institute configuration successfully saved!');
        fetchInstitutesList();
        fetchBatchSettingsAndInstitutes();
        if (data.institute) {
          setSelectedInstitute((prev: any) => ({
            ...prev,
            ...data.institute,
            customMinStudentsToActivateBatch: data.institute.minStudentsToActivateBatch ?? null,
            pricing: data.institute.pricing || prev?.pricing,
            featureFlags: data.institute.featureFlags || editFeatureFlags
          }));
        }
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error updating institute: ' + e.message);
    } finally {
      setSavingInstConfig(false);
    }
  };

  const handleQuickToggleStatus = async (inst: any) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Modifying institute status is disabled.");
      return;
    }
    const nextStatus = inst.status === 'approved' ? 'suspended' : 'approved';
    const confirmMsg = nextStatus === 'suspended'
      ? `Are you sure you want to SUSPEND "${inst.name}"? Faculty and students will be locked out immediately.`
      : `Re-activate "${inst.name}"?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await fetch(`/api/platform/institutes/${inst.id}/update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        fetchInstitutesList();
        if (selectedInstitute?.id === inst.id) {
          setSelectedInstitute((prev: any) => ({ ...prev, status: nextStatus }));
        }
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error toggling status: ' + e.message);
    }
  };

  const handleApproveInstitute = async (inst: any) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Approving institutes is disabled.");
      return;
    }
    if (!window.confirm(`Approve and verify institute "${inst.name}" (Code: ${inst.code})? This will immediately activate full dashboard access for their director and faculty.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/platform/institutes/${inst.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      const data = await res.json();
      if (data.success) {
        alert(`✓ Institute "${inst.name}" has been approved and activated!`);
        fetchInstitutesList();
        if (selectedInstitute?.id === inst.id) {
          setSelectedInstitute((prev: any) => ({ ...prev, status: 'approved', isVerified: true }));
        }
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error approving institute: ' + e.message);
    }
  };

  const handleRejectInstitute = async (inst: any) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Rejecting institutes is disabled.");
      return;
    }
    const reason = window.prompt(`Enter rejection reason for "${inst.name}":`, 'Verification details could not be validated by platform administration.');
    if (reason === null) return;

    try {
      const res = await fetch(`/api/platform/institutes/${inst.id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      if (data.success) {
        alert(`Institute application for "${inst.name}" has been rejected.`);
        fetchInstitutesList();
        if (selectedInstitute?.id === inst.id) {
          setSelectedInstitute((prev: any) => ({ ...prev, status: 'rejected', rejectionReason: reason }));
        }
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error rejecting institute: ' + e.message);
    }
  };

  const handleDeleteInstitute = async (inst: any) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access.");
      return;
    }
    if (!window.confirm(`PERMANENT ACTION:\n\nAre you sure you want to permanently delete institute "${inst.name}" (Code: ${inst.code})?\n\nThis will completely erase the institute and all its members, batches, and notes from both the Supabase cloud database and server cache.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/platform/institutes/${inst.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      const data = await res.json();
      if (data.success) {
        alert(`✓ Institute "${inst.name}" deleted permanently.`);
        fetchInstitutesList();
        if (selectedInstitute?.id === inst.id) {
          setSelectedInstitute(null);
        }
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error deleting institute: ' + e.message);
    }
  };

  const handleSyncSupabaseCloud = async () => {
    setLoadingInstitutes(true);
    try {
      const res = await fetch('/api/platform/sync-supabase', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      const data = await res.json();
      if (data.success) {
        alert(`✓ ${data.message}`);
        fetchInstitutesList();
      } else {
        alert('Error syncing: ' + data.error);
      }
    } catch (e: any) {
      alert('Sync failed: ' + e.message);
    } finally {
      setLoadingInstitutes(false);
    }
  };

  const handleExecuteWalletAdjustment = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Financial adjustments are disabled.");
      return;
    }
    if (!selectedInstitute || !walletAdjAmount) return;
    setWalletAdjLoading(true);
    try {
      const res = await fetch(`/api/platform/institutes/${selectedInstitute.id}/wallet/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({
          amountInr: walletAdjAmount,
          type: walletAdjType,
          reason: walletAdjReason || 'Platform Admin Adjustment'
        })
      });
      const data = await res.json();
      if (data.success) {
        alert(`✓ Success: ${data.message} New Balance: ₹${Number(data.walletBalanceInr).toLocaleString('en-IN')}`);
        setSelectedInstitute((prev: any) => ({ ...prev, walletBalanceInr: data.walletBalanceInr }));
        fetchInstitutesList();
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error: ' + e.message);
    } finally {
      setWalletAdjLoading(false);
    }
  };

  const handleResetDirectorPassword = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Password resets are disabled.");
      return;
    }
    if (!selectedInstitute || !newDirectorPass) {
      alert('Please enter a new password.');
      return;
    }
    const passCheck = validateStrongPassword(newDirectorPass);
    if (!passCheck.isValid) {
      alert(passCheck.error || 'Password must meet security requirements.');
      return;
    }
    setResetPassLoading(true);
    try {
      const res = await fetch(`/api/platform/institutes/${selectedInstitute.id}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ newPassword: newDirectorPass })
      });
      const data = await res.json();
      if (data.success) {
        alert('✓ ' + data.message);
        setNewDirectorPass('');
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error: ' + e.message);
    } finally {
      setResetPassLoading(false);
    }
  };

  const handleImpersonateInstitute = async (instId: string) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Impersonation is disabled.");
      return;
    }
    try {
      const res = await fetch(`/api/platform/institutes/${instId}/impersonate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      const data = await res.json();
      if (data.success && data.token) {
        localStorage.setItem('token', data.token);
        window.open(`/?institute=${instId}`, '_blank');
      } else {
        alert('Failed to impersonate institute: ' + (data.error || 'Unknown error'));
      }
    } catch (e: any) {
      alert('Impersonation error: ' + e.message);
    }
  };

  const handleRemoveMember = async (member: any) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Member deletion is disabled.");
      return;
    }
    if (!selectedInstitute || !member?.id) return;
    if (member.role === 'institute_admin') {
      alert('To delete the Institute Director & entire institute, use the "Delete Institute" button.');
      return;
    }
    const roleLabel = member.role === 'teacher' ? 'Teacher' : 'Student';
    if (!window.confirm(`Permanently delete ${roleLabel} "${member.name}" (${member.loginId || member.email})?\n\nThey will be removed from all batches and their login will be revoked.`)) return;
    try {
      const res = await fetch(`/api/platform/institutes/${selectedInstitute.id}/members/${member.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      const data = await res.json();
      if (data.success) {
        fetchInstituteMembers(selectedInstitute.id);
        fetchInstitutesList();
      } else {
        alert('Error: ' + (data.error || 'Failed to delete member'));
      }
    } catch (e: any) {
      alert('Error deleting member: ' + e.message);
    }
  };

  const handleDeleteInstituteFromPlatform = async (instId: string, instName: string) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Deleting institutes is disabled.");
      return;
    }
    const input = window.prompt(`Type DELETE to permanently remove "${instName}" and all associated student/teacher records:`);
    if (input !== 'DELETE') return;

    try {
      const res = await fetch(`/api/institute/${instId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      const data = await res.json();
      if (data.success) {
        alert('✓ ' + data.message);
        setSelectedInstitute(null);
        fetchInstitutesList();
      } else {
        alert('Error: ' + data.error);
      }
    } catch (e: any) {
      alert('Error: ' + e.message);
    }
  };

  const fetchAdminMetrics = async () => {
    setLoadingMetrics(true);
    try {
      const response = await fetch('/api/admin/metrics', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setMetrics(data);
        if (data.metrics) {
          setRichMetrics(data.metrics);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingMetrics(false);
    }
  };

  const fetchUserProfiles = async () => {
    try {
      const response = await fetch('/api/admin/users', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setUserList(data.users || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchUsersList = async () => {
    setLoadingUsers(true);
    try {
      const response = await fetch('/api/admin/users-list', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setUsersList(data.users || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchContentLists = async () => {
    setLoadingContent(true);
    try {
      const response = await fetch('/api/admin/content-list', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setContentLists(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingContent(false);
    }
  };

  const fetchLedgerList = async () => {
    setLoadingLedger(true);
    try {
      const response = await fetch('/api/admin/ledger-list', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setLedgerList(data.ledger || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingLedger(false);
    }
  };

  const fetchAuditLogs = async (offsetOverride?: number) => {
    const nextOffset = typeof offsetOverride === 'number' ? Math.max(0, offsetOverride) : auditOffset;
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({
        limit: '50',
        offset: String(nextOffset),
      });
      if (auditSearch.trim()) params.set('search', auditSearch.trim());
      if (auditMethodFilter !== 'all') params.set('method', auditMethodFilter);

      const response = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setAuditLogs(Array.isArray(data.logs) ? data.logs : []);
        setAuditTotal(typeof data.total === 'number' ? data.total : 0);
        setAuditOffset(typeof data.offset === 'number' ? data.offset : nextOffset);
        setAuditSource(data.source === 'memory_fallback' ? 'memory_fallback' : 'supabase');
        setAuditMigrationPending(Boolean(data.migrationPending));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setAuditLoading(false);
    }
  };

  const fetchSystemConfigurations = async () => {
    try {
      const response = await fetch('/api/admin/settings', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setSmtp(data.smtp);
        setApi(data.api);
        setCms({ ...DEFAULT_CMS_CONTENT, ...(data.cms || {}) });
        if (data.coupons) {
          setCoupons(data.coupons);
        }
        if (data.geminiKeys) {
          setGeminiKeys(data.geminiKeys);
        }
        if (data.plans) {
          setPlans(data.plans);
        }
        if (data.rules) {
          setSystemRules({
            noteGenerationCost: data.rules.noteGenerationCost ?? 1,
            pdfExportCost: data.rules.pdfExportCost ?? 0,
            handwrittenNoteCost: data.rules.handwrittenNoteCost ?? 1,
            quizGenerationCost: data.rules.quizGenerationCost ?? 1,
            mindMapCost: data.rules.mindMapCost ?? 2,
            flashcardCost: data.rules.flashcardCost ?? 1,
            aiTeacherCost: data.rules.aiTeacherCost ?? 1,
            summaryAuditCost: data.rules.summaryAuditCost ?? 1,
            ytCredits30: data.rules.ytCredits30 ?? 1,
            ytCredits60: data.rules.ytCredits60 ?? 2,
            ytCredits90: data.rules.ytCredits90 ?? 3,
            ytCredits120: data.rules.ytCredits120 ?? 4,
            audioCredits30: data.rules.audioCredits30 ?? 1,
            audioCredits60: data.rules.audioCredits60 ?? 2,
            audioCredits90: data.rules.audioCredits90 ?? 3,
            audioCredits120: data.rules.audioCredits120 ?? 4,
            recCredits30: data.rules.recCredits30 ?? 1,
            recCredits60: data.rules.recCredits60 ?? 2,
            recCredits90: data.rules.recCredits90 ?? 3,
            recCredits120: data.rules.recCredits120 ?? 4
          });
        }
      }

      // Also get coupons & plans
      const pRes = await fetch('/api/plans');
      if (pRes.ok) {
        const pData = await pRes.json();
        setPlans(pData.plans || []);
      }

      // Fetch global B2B batch activation threshold & per-student rate
      try {
        const bRes = await fetch('/api/platform/batch-settings');
        if (bRes.ok) {
          const bData = await bRes.json();
          if (typeof bData.defaultMinStudentsToActivateBatch === 'number') {
            setGlobalBatchMinStudents(bData.defaultMinStudentsToActivateBatch);
          }
          if (typeof bData.defaultPricePerStudentPerMonthInr === 'number') {
            setGlobalStudentRate(bData.defaultPricePerStudentPerMonthInr);
          }
        }
      } catch (err) {
        console.error('Failed to fetch batch settings', err);
      }



    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveRules = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Rule modifications are disabled.");
      return;
    }
    try {
      setActionMsg('Saving rules configuration & syncing to Supabase...');
      const response = await fetch('/api/admin/rules/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify(systemRules)
      });
      if (response.ok) {
        const data = await response.json();
        setActionMsg('System rules & credit costs updated & persisted in Supabase!');
        setTimeout(() => setActionMsg(''), 4000);
      } else {
        setActionMsg('Failed to update system rules');
      }
    } catch (e: any) {
      setActionMsg(`Error updating rules: ${e.message}`);
    }
  };

  const handleSaveGlobalBatchThreshold = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Batch settings modifications are disabled.");
      return;
    }
    if (!globalBatchMinStudents || globalBatchMinStudents < 1) {
      setActionMsg('Minimum students required to start a batch must be at least 1.');
      return;
    }
    setSavingBatchSettings(true);
    try {
      setActionMsg('Updating global batch activation threshold...');
      const response = await fetch('/api/platform/batch-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ defaultMinStudentsToActivateBatch: Number(globalBatchMinStudents) })
      });
      if (response.ok) {
        const data = await response.json();
        setGlobalBatchMinStudents(data.defaultMinStudentsToActivateBatch);
        setActionMsg(`✓ Global default batch threshold set to ${data.defaultMinStudentsToActivateBatch} student(s)! All inheriting institutes & batches synced.`);
        await Promise.all([fetchBatchSettingsAndInstitutes(), fetchInstitutesList()]);
        setTimeout(() => setActionMsg(''), 4000);
      } else {
        const err = await response.json().catch(() => ({}));
        setActionMsg(`Failed to update batch threshold: ${err.error || 'Server error'}`);
      }
    } catch (e: any) {
      setActionMsg(`Error updating batch threshold: ${e.message}`);
    } finally {
      setSavingBatchSettings(false);
    }
  };

  const fetchBatchSettingsAndInstitutes = async () => {
    try {
      const bRes = await fetch('/api/platform/batch-settings', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        }
      });
      if (bRes.ok) {
        const bData = await bRes.json();
        if (typeof bData.defaultMinStudentsToActivateBatch === 'number') {
          setGlobalBatchMinStudents(bData.defaultMinStudentsToActivateBatch);
        }
        if (typeof bData.defaultPricePerStudentPerMonthInr === 'number') {
          setGlobalStudentRate(bData.defaultPricePerStudentPerMonthInr);
        }
        if (Array.isArray(bData.institutes)) {
          setPlatformInstitutes(bData.institutes);
        }
      }
    } catch (err) {
      console.error('Failed to fetch batch settings', err);
    }
  };

  const handleSaveGlobalStudentRate = async () => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Pricing modifications are disabled.");
      return;
    }
    if (globalStudentRate === undefined || globalStudentRate < 0) {
      setActionMsg('Global per-student rate must be a valid non-negative number.');
      return;
    }
    setSavingPricingSettings(true);
    try {
      setActionMsg('Updating global per-student rate...');
      const response = await fetch('/api/platform/pricing-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ defaultPricePerStudentPerMonthInr: Number(globalStudentRate) })
      });
      if (response.ok) {
        const data = await response.json();
        setGlobalStudentRate(data.defaultPricePerStudentPerMonthInr);
        setActionMsg(`✓ Global student rate set to ₹${data.defaultPricePerStudentPerMonthInr}/student/mo!`);
        await fetchInstitutesList();
        setTimeout(() => setActionMsg(''), 4000);
      } else {
        const err = await response.json().catch(() => ({}));
        setActionMsg(`Failed to update per-student rate: ${err.error || 'Server error'}`);
      }
    } catch (e: any) {
      setActionMsg(`Error updating rate: ${e.message}`);
    } finally {
      setSavingPricingSettings(false);
    }
  };

  const handleUpdateInstituteThreshold = async (instituteId: string, customVal: number | null) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Threshold modifications are disabled.");
      return;
    }
    try {
      setActionMsg('Updating institute batch threshold...');
      const response = await fetch(`/api/platform/institutes/${instituteId}/threshold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ minStudentsToActivate: customVal })
      });
      if (response.ok) {
        setActionMsg(`Custom threshold for institute updated successfully.`);
        setEditingInstThresholdId(null);
        await fetchBatchSettingsAndInstitutes();
        setTimeout(() => setActionMsg(''), 4000);
      } else {
        const err = await response.json().catch(() => ({}));
        setActionMsg(`Failed: ${err.error || 'Server error'}`);
      }
    } catch (e: any) {
      setActionMsg(`Error: ${e.message}`);
    }
  };

  const handleUpdateBatchThreshold = async (instituteId: string, batchId: string, customVal: number | null) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Threshold modifications are disabled.");
      return;
    }
    try {
      setActionMsg('Updating individual batch threshold...');
      const response = await fetch(`/api/platform/institutes/${instituteId}/batches/${batchId}/threshold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || (user ? user.id : '')}`
        },
        body: JSON.stringify({ minStudentsToActivate: customVal })
      });
      if (response.ok) {
        setActionMsg(`Batch custom threshold updated successfully.`);
        setEditingBatchThresholdId(null);
        await fetchBatchSettingsAndInstitutes();
        setTimeout(() => setActionMsg(''), 4000);
      } else {
        const err = await response.json().catch(() => ({}));
        setActionMsg(`Failed: ${err.error || 'Server error'}`);
      }
    } catch (e: any) {
      setActionMsg(`Error: ${e.message}`);
    }
  };

  const handleUserAction = async (targetUserId: string, action: 'suspend' | 'activate' | 'delete' | 'assign-plan', assignPlan?: string) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. User management modifications are disabled.");
      return;
    }
    if (action === 'delete') {
      if (!window.confirm("Are you sure you want to permanently delete this user?")) return;
    }
    
    try {
      const response = await fetch('/api/admin/users/action', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ action, targetUserId, assignPlan }),
      });
      if (response.ok) {
        setActionMsg(`User action executed successfully.`);
        fetchUsersList();
        fetchUserProfiles();
      } else {
        const err = await response.json();
        setActionMsg(`Action failed: ${err.error || 'Server error'}`);
      }
    } catch (err) {
      setActionMsg('Failed to update user profiles.');
    }
  };

  const handleUpdateCredits = async (targetUserId: string, change: number) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Credit adjustments are disabled.");
      return;
    }
    if (!change || isNaN(change)) {
      setActionMsg('Error: Please specify a non-zero numeric amount.');
      return;
    }
    try {
      const response = await fetch('/api/admin/users/action', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          action: 'update-credits',
          targetUserId,
          creditsChange: change
        })
      });
      if (response.ok) {
        setActionMsg(`Credits successfully adjusted for user!`);
        fetchUsersList();
        setEditingUserId(null);
        setCreditChangeVal(0);
      } else {
        const err = await response.json();
        setActionMsg(`Error: ${err.error || 'Failed to adjust credits'}`);
      }
    } catch (e: any) {
      setActionMsg(`Error: ${e.message}`);
    }
  };

  const handleDeleteContent = async (id: string, featureType: string) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Content deletions are disabled.");
      return;
    }
    if (!window.confirm(`Are you sure you want to delete this ${featureType}?`)) return;
    try {
      const response = await fetch('/api/admin/content/delete', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ id, featureType })
      });
      if (response.ok) {
        setActionMsg(`Successfully deleted ${featureType}`);
        fetchContentLists();
      } else {
        const err = await response.json();
        setActionMsg(`Error: ${err.error || 'Failed to delete'}`);
      }
    } catch (e: any) {
      setActionMsg(`Error: ${e.message}`);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Creating coupons is disabled.");
      return;
    }
    try {
      const response = await fetch('/api/admin/coupons/save', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(newCoupon),
      });
      if (response.ok) {
        setActionMsg('Coupon created/updated successfully.');
        setNewCoupon({ code: '', discountType: 'percentage', discountValue: 10, expiryDate: '2027-12-31', usageLimit: 100 });
        fetchSystemConfigurations();
      }
    } catch (err) {
      setActionMsg('Failed to store coupon.');
    }
  };

  const handleDeleteCoupon = async (code: string) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Deleting coupons is disabled.");
      return;
    }
    if (!window.confirm(`Delete coupon code ${code}?`)) return;
    try {
      const response = await fetch('/api/admin/coupons/delete', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ code }),
      });
      if (response.ok) {
        setActionMsg('Coupon removed successfully.');
        fetchSystemConfigurations();
      }
    } catch (err) {
      console.error(err);
    }
  };



  const handleSaveConfigs = async (section: 'smtp' | 'api' | 'cms') => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Configuration modifications are disabled.");
      return;
    }
    try {
      const payload = section === 'smtp' ? { smtp } : section === 'api' ? { api } : { cms };
      const response = await fetch('/api/admin/settings/save', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ section, payload }),
      });
      if (response.ok) {
        setActionMsg(`Saved ${section.toUpperCase()} system settings.`);
        if (section === 'cms') {
          updateFaviconInDom(cms.faviconUrl, cms.brandPrimaryColor, cms.brandSecondaryColor);
          window.dispatchEvent(new CustomEvent('elite:cms-updated', { detail: cms }));
        }
        fetchSystemConfigurations();
      }
    } catch (err) {
      setActionMsg('Failed to store system configurations.');
    }
  };

  const handleGeminiKeyAction = async (action: 'add' | 'delete' | 'toggle' | 'set-primary' | 'update-priority', keyId: string, extraData?: any) => {
    if (isReadOnly) {
      alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. API key modifications are disabled.");
      return;
    }
    try {
      const bodyPayload = action === 'add' 
        ? { name: newKeyName, keyValue: newKeyValue, enabled: newKeyEnabled }
        : { keyId, extraData };

      const response = await fetch('/api/admin/gemini-keys/action', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ action, ...bodyPayload }),
      });
      
      if (response.ok) {
        setActionMsg(`Key pool modified: ${action.toUpperCase()} action successfully compiled.`);
        setNewKeyName('');
        setNewKeyValue('');
        fetchSystemConfigurations();
      } else {
        const errorRes = await response.json();
        setActionMsg(`Gemini keys action failed: ${errorRes.error || 'Server rejected key adjustments'}`);
      }
    } catch (e: any) {
      setActionMsg(`Gemini key adjustment exception: ${e.message}`);
    }
  };

  // Filters for dynamic rendering
  const filteredUsers = usersList.filter(u => {
    const query = userSearch.toLowerCase();
    return u.name.toLowerCase().includes(query) || u.email.toLowerCase().includes(query);
  });

  const filteredContent = (contentLists[contentTab] || []).filter((item: any) => {
    const query = contentSearch.toLowerCase();
    return (item.title || '').toLowerCase().includes(query) || (item.userEmail || '').toLowerCase().includes(query);
  });

  const filteredLedger = ledgerList.filter(row => {
    const query = ledgerSearch.toLowerCase();
    const matchesQuery = row.userEmail.toLowerCase().includes(query) || (row.description || '').toLowerCase().includes(query);
    const matchesFeature = ledgerFeatureFilter === 'all' || row.featureType.toLowerCase() === ledgerFeatureFilter.toLowerCase();
    
    let matchesType = true;
    if (ledgerTypeFilter === 'deduction') {
      matchesType = row.amount < 0;
    } else if (ledgerTypeFilter === 'grant') {
      matchesType = row.amount > 0 && row.type !== 'admin_adjustment';
    } else if (ledgerTypeFilter === 'admin_adjustment') {
      matchesType = row.type === 'admin_adjustment';
    }

    let matchesDate = true;
    if (ledgerStartDate) {
      matchesDate = matchesDate && new Date(row.createdAt) >= new Date(ledgerStartDate);
    }
    if (ledgerEndDate) {
      matchesDate = matchesDate && new Date(row.createdAt) <= new Date(ledgerEndDate + 'T23:59:59');
    }

    return matchesQuery && matchesFeature && matchesType && matchesDate;
  });

  if (user && user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#F7F2E9] text-[#171613] font-sans flex flex-col items-center justify-center p-6 text-center" id="super-admin-denied">
        <ShieldAlert className="h-16 w-16 text-rose-500 mb-4" />
        <h2 className="text-2xl font-black text-[#171613] mb-2 tracking-tight">Access Restricted</h2>
        <p className="text-[#625F58] text-sm max-w-md mb-6 leading-relaxed">
          Administrator privileges are required to view the Super Admin Tower. Your current account ({user.email}) does not have administrative clearance.
        </p>
        <button
          onClick={() => onNavigate ? onNavigate('home') : (window.location.href = '/')}
          className="px-6 py-2.5 rounded-xl bg-[#7C4DEF] text-white hover:bg-[#6337D6] font-bold text-xs transition-colors cursor-pointer shadow-xs"
        >
          Return to Platform Home
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fcf8f5] dark:bg-[#121110] text-[#171613] dark:text-[#F3F1EC] font-sans pb-16 transition-colors duration-200 overflow-x-hidden w-full max-w-full" id="super-admin-layout">
      {/* Premium Header */}
      <div className="border-b border-[#E5DACE] dark:border-[#2A2926] bg-[#fcf8f5]/95 dark:bg-[#121110]/95 backdrop-blur-md px-6 py-4 sticky top-0 z-20 shadow-xs transition-colors duration-200">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div 
            onClick={() => setAdminTab('overview')}
            className="cursor-pointer select-none group"
            title="Click to go to Overview"
          >
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#A78BFA] text-[11px] font-bold">
                <ShieldCheck className="h-3.5 w-3.5" />
                Super Admin Console
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#171613] dark:text-white mt-1 tracking-tight font-sans group-hover:text-[#7C4DEF] transition-colors">
              Platform Control Center
            </h1>
          </div>
          
          <div className="flex items-center gap-2.5">
            <ThemeToggle variant="button" />

            <button
              onClick={() => {
                fetchAdminMetrics();
                fetchInstitutesList();
                if (adminTab === 'institutes') fetchInstitutesList();
                if (adminTab === 'users') fetchUsersList();
                if (adminTab === 'content') fetchContentLists();
                if (adminTab === 'ledger') fetchLedgerList();
                if (adminTab === 'audit') fetchAuditLogs();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1E1D1A] px-3.5 py-2 text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] hover:bg-[#F0EFEC] dark:hover:bg-[#2A2926] cursor-pointer transition-all shadow-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync Data
            </button>
            
            {onNavigate && (
              <button
                onClick={() => onNavigate('dashboard')}
                className="flex items-center gap-1.5 rounded-lg bg-[#7C4DEF] hover:bg-[#6838df] text-white font-semibold text-xs py-2 px-3.5 cursor-pointer transition-all shadow-xs active:translate-y-px"
              >
                Go to Portal
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mt-8">
        
        {/* Read-Only Auditor Mode Warning Banner */}
        {user?.accessLevel === 'read_only' && (
          <div className="mb-6 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-center justify-between text-xs animate-fade-in text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <p className="font-bold">Read-Only Audit Mode Active</p>
                <p className="text-[11px] text-amber-700 dark:text-amber-300">You are browsing the Super Admin Console with audit-level permissions. System mutations, deletions, and role promotions are restricted.</p>
              </div>
            </div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700">
              Audit Mode
            </span>
          </div>
        )}

        {/* Status Alerts Block */}
        {actionMsg && (
          <div className="mb-6 rounded-xl border border-[#7C4DEF]/30 dark:border-[#7C4DEF]/50 bg-[#E9DFFF] dark:bg-[#2A1E4A] p-4 flex items-center justify-between text-xs animate-fade-in text-[#171613] dark:text-white">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#7C4DEF] dark:text-[#A78BFA] shrink-0" />
              <p className="font-medium">{actionMsg}</p>
            </div>
            <button 
              onClick={() => setActionMsg('')} 
              className="text-[#7C4DEF] dark:text-[#A78BFA] hover:text-[#171613] dark:hover:text-white font-bold cursor-pointer px-2"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          
          {/* Operations Navigation Sidebar */}
          <aside className="lg:col-span-3 space-y-4">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#8A867D] dark:text-[#A19D95] font-bold block px-3 mb-1.5">Platform</span>
              <div className="space-y-1.5">
                <button
                  onClick={() => setAdminTab('overview')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'overview'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard Overview
                </button>

                <button
                  onClick={() => setAdminTab('institutes')}
                  className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'institutes'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Building2 className="h-4 w-4" />
                    <span>Institutes</span>
                  </div>
                  {b2bMetrics.totalInstitutes > 0 && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      adminTab === 'institutes' ? 'bg-white/25 text-white' : 'bg-[#7C4DEF]/15 dark:bg-[#7C4DEF]/25 text-[#7C4DEF] dark:text-[#C4B5FD]'
                    }`}>
                      {b2bMetrics.totalInstitutes}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setAdminTab('users')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'users'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  User Management
                </button>

                <button
                  onClick={() => setAdminTab('content')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'content'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <BookOpen className="h-4 w-4" />
                  Content Management
                </button>

                <button
                  onClick={() => setAdminTab('ledger')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'ledger'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <CreditCard className="h-4 w-4" />
                  Credit Ledger Activity
                </button>

                <button
                  onClick={() => setAdminTab('audit')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'audit'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <ShieldAlert className="h-4 w-4" />
                  Audit Logs
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#8A867D] dark:text-[#A19D95] font-bold block px-3 mb-1.5">Promotion & Billing</span>
              <div className="space-y-1.5">
                <button
                  onClick={() => setAdminTab('coupons')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'coupons'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <Tag className="h-4 w-4" />
                  Coupons Setup
                </button>

                <button
                  onClick={() => setAdminTab('plans')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'plans'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <Award className="h-4 w-4" />
                  SaaS Plans List
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#8A867D] dark:text-[#A19D95] font-bold block px-3 mb-1.5">System Configs</span>
              <div className="space-y-1.5">
                <button
                  onClick={() => setAdminTab('config')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'config'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <Settings className="h-4 w-4" />
                  SMTP & Dynamic Costs
                </button>

                <button
                  onClick={() => setAdminTab('cms')}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
                    adminTab === 'cms'
                      ? 'bg-gradient-to-r from-[#7C4DEF] to-[#6939e3] text-white shadow-[0_4px_14px_rgba(124,77,239,0.3)] translate-x-0.5'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:bg-white dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white hover:shadow-xs border border-transparent hover:border-[#E5DACE]/80 dark:hover:border-[#2A2926]'
                  }`}
                >
                  <Grid className="h-4 w-4" />
                  Site Branding & CMS
                </button>
              </div>
            </div>
          </aside>

          {/* Main Workspace Terminal */}
          <main className="lg:col-span-9 space-y-6">

            {/* OVERVIEW TAB */}
            {adminTab === 'overview' && (
              <div className="space-y-6 animate-fade-in">
                
                {/* 3D Modern Quick Actions Command Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-white via-white to-[#FBF9F6] dark:from-[#1A1916] dark:via-[#1A1916] dark:to-[#161513] border border-[#E5DACE]/80 dark:border-[#2A2926] shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-2.5 w-2.5 rounded-full bg-[#7C4DEF] animate-pulse" />
                    <div>
                      <div className="text-xs font-bold text-[#171613] dark:text-white">Quick Actions</div>
                      <div className="text-[10px] text-[#8A867D] dark:text-[#A19D95]">1-click shortcuts to key management tasks</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setAdminTab('institutes')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#7C4DEF] to-[#6838df] text-white text-xs font-semibold shadow-[0_2px_8px_rgba(124,77,239,0.3)] hover:shadow-[0_4px_12px_rgba(124,77,239,0.4)] hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      Institutes
                    </button>
                    <button
                      onClick={() => setAdminTab('users')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-[#F3F1EC] text-xs font-semibold shadow-xs hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#A78BFA]" />
                      Manage Users
                    </button>
                    <button
                      onClick={() => setAdminTab('content')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-[#F3F1EC] text-xs font-semibold shadow-xs hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      Content Library
                    </button>
                    <button
                      onClick={() => setAdminTab('config')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-[#F3F1EC] text-xs font-semibold shadow-xs hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
                    >
                      <Sliders className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      Cost Rules
                    </button>
                  </div>
                </div>

                {/* 4 Core Executive Metric Cards with Modern 3D Tactile Styling & Click-to-Jump */}
                <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                  
                  {/* Card 1: Total Users */}
                  <div 
                    onClick={() => setAdminTab('users')}
                    className="group relative overflow-hidden rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white via-white to-[#FBF9F6] dark:from-[#1A1916] dark:via-[#1A1916] dark:to-[#161513] p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] hover:shadow-[0_12px_28px_-6px_rgba(99,102,241,0.18)] hover:-translate-y-1 transition-all duration-200 cursor-pointer active:translate-y-0 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95]">Total Users</span>
                      <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 text-white shadow-[0_4px_12px_rgba(99,102,241,0.35)] ring-1 ring-white/30">
                        <Users className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="text-2xl font-bold tracking-tight text-[#171613] dark:text-white">
                        {richMetrics.totalUsers.toLocaleString()}
                      </div>
                      <div className="flex items-center justify-between mt-2.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/40 shadow-xs">
                          <ArrowUpRight className="h-3 w-3" /> +{richMetrics.newUsersToday} today
                        </span>
                        <span className="text-[10px] font-semibold text-[#7C4DEF] dark:text-[#A78BFA] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                          Manage →
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: B2B Institutes */}
                  <div 
                    onClick={() => setAdminTab('institutes')}
                    className="group relative overflow-hidden rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white via-white to-[#FBF9F6] dark:from-[#1A1916] dark:via-[#1A1916] dark:to-[#161513] p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] hover:shadow-[0_12px_28px_-6px_rgba(124,77,239,0.18)] hover:-translate-y-1 transition-all duration-200 cursor-pointer active:translate-y-0 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95]">Active Institutes</span>
                      <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#7C4DEF] to-[#5925dc] text-white shadow-[0_4px_12px_rgba(124,77,239,0.35)] ring-1 ring-white/30">
                        <Building2 className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="text-2xl font-bold tracking-tight text-[#171613] dark:text-white">
                        {b2bMetrics.totalInstitutes.toLocaleString()}
                      </div>
                      <div className="flex items-center justify-between mt-2.5">
                        <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                          {b2bMetrics.totalBatches} batches • {b2bMetrics.totalStudents} students
                        </span>
                        <span className="text-[10px] font-semibold text-[#7C4DEF] dark:text-[#A78BFA] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                          View →
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Study Content */}
                  <div 
                    onClick={() => setAdminTab('content')}
                    className="group relative overflow-hidden rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white via-white to-[#FBF9F6] dark:from-[#1A1916] dark:via-[#1A1916] dark:to-[#161513] p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] hover:shadow-[0_12px_28px_-6px_rgba(59,130,246,0.18)] hover:-translate-y-1 transition-all duration-200 cursor-pointer active:translate-y-0 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95]">Study Materials</span>
                      <div className="p-2.5 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-600 text-white shadow-[0_4px_12px_rgba(59,130,246,0.35)] ring-1 ring-white/30">
                        <BookOpen className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="text-2xl font-bold tracking-tight text-[#171613] dark:text-white">
                        {(richMetrics.totalNotes + richMetrics.totalQuizzes + richMetrics.totalMindMaps + richMetrics.totalFlashcardSets).toLocaleString()}
                      </div>
                      <div className="flex items-center justify-between mt-2.5">
                        <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                          {richMetrics.totalNotes} notes • {richMetrics.totalQuizzes} tests
                        </span>
                        <span className="text-[10px] font-semibold text-[#7C4DEF] dark:text-[#A78BFA] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                          Inspect →
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 4: Credit Pool */}
                  <div 
                    onClick={() => setAdminTab('ledger')}
                    className="group relative overflow-hidden rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white via-white to-[#FBF9F6] dark:from-[#1A1916] dark:via-[#1A1916] dark:to-[#161513] p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] hover:shadow-[0_12px_28px_-6px_rgba(245,158,11,0.18)] hover:-translate-y-1 transition-all duration-200 cursor-pointer active:translate-y-0 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95]">Remaining Credits</span>
                      <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-[0_4px_12px_rgba(245,158,11,0.35)] ring-1 ring-white/30">
                        <Coins className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="text-2xl font-bold tracking-tight text-[#171613] dark:text-white">
                        {richMetrics.totalCreditsRemaining.toLocaleString()}
                      </div>
                      <div className="flex items-center justify-between mt-2.5">
                        <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                          {richMetrics.totalCreditsUsed.toLocaleString()} used
                        </span>
                        <span className="text-[10px] font-semibold text-[#7C4DEF] dark:text-[#A78BFA] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                          Ledger →
                        </span>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Content & Engagement Granular Stats with 3D Tactile Click-to-Filter */}
                <div className="rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white to-[#FBF9F6] dark:from-[#1A1916] dark:to-[#161513] p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.04)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
                  <div className="flex items-center justify-between mb-4 border-b border-[#E5DACE]/80 dark:border-[#2A2926] pb-3">
                    <div>
                      <span className="text-xs font-bold text-[#171613] dark:text-white block">Content & Activity Distribution</span>
                      <span className="text-[10px] text-[#8A867D] dark:text-[#A19D95]">Click any item to view that category in the Content Library</span>
                    </div>
                    <span className="text-[11px] text-[#7C4DEF] dark:text-[#A78BFA] font-semibold">Active Indexes</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <button
                      onClick={() => { setAdminTab('content'); setContentTab('notes'); }}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] shadow-xs hover:shadow-md hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95] mb-1.5">
                        <span className="font-semibold text-[11px]">Notes</span>
                        <FileText className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#A78BFA] group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="text-xl font-bold text-[#171613] dark:text-white">{richMetrics.totalNotes}</div>
                    </button>

                    <button
                      onClick={() => { setAdminTab('content'); setContentTab('quizzes'); }}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] shadow-xs hover:shadow-md hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95] mb-1.5">
                        <span className="font-semibold text-[11px]">Tests</span>
                        <HelpCircle className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="text-xl font-bold text-[#171613] dark:text-white">{richMetrics.totalQuizzes}</div>
                    </button>

                    <button
                      onClick={() => { setAdminTab('content'); setContentTab('mindmaps'); }}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] shadow-xs hover:shadow-md hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95] mb-1.5">
                        <span className="font-semibold text-[11px]">Mind Maps</span>
                        <Network className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="text-xl font-bold text-[#171613] dark:text-white">{richMetrics.totalMindMaps}</div>
                    </button>

                    <button
                      onClick={() => { setAdminTab('content'); setContentTab('flashcards'); }}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] shadow-xs hover:shadow-md hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95] mb-1.5">
                        <span className="font-semibold text-[11px]">Flashcards</span>
                        <Layers className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="text-xl font-bold text-[#171613] dark:text-white">{richMetrics.totalFlashcardSets}</div>
                    </button>

                    <button
                      onClick={() => { setAdminTab('content'); setContentTab('publicShares'); }}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] shadow-xs hover:shadow-md hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95] mb-1.5">
                        <span className="font-semibold text-[11px]">Shares</span>
                        <Link2 className="h-3.5 w-3.5 text-pink-600 dark:text-pink-400 group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="text-xl font-bold text-[#171613] dark:text-white">{richMetrics.publicSharedNotes}</div>
                    </button>

                    <button
                      onClick={() => setAdminTab('ledger')}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] shadow-xs hover:shadow-md hover:bg-[#F0EFEC] dark:hover:bg-[#2D2C28] hover:-translate-y-0.5 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95] mb-1.5">
                        <span className="font-semibold text-[11px]">Ledger</span>
                        <CreditCard className="h-3.5 w-3.5 text-[#625F58] dark:text-[#A19D95] group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="text-xl font-bold text-[#171613] dark:text-white">{richMetrics.totalLedgerEntries}</div>
                    </button>
                  </div>
                </div>

                {/* Infrastructure & System Health */}
                <div className="rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white to-[#FBF9F6] dark:from-[#1A1916] dark:to-[#161513] p-5 space-y-4 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.04)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5DACE]/80 dark:border-[#2A2926] pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Activity className="h-4 w-4 text-[#7C4DEF] dark:text-[#A78BFA]" />
                        <h3 className="text-sm font-bold text-[#171613] dark:text-white">Platform Infrastructure & Connectivity</h3>
                      </div>
                      <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">Database connectivity, subscription run-rate, and API overhead telemetry.</p>
                    </div>
                    
                    <div className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-300/80 text-emerald-800 dark:from-emerald-950/40 dark:to-teal-950/40 dark:border-emerald-800/40 dark:text-emerald-300 px-3 py-1 text-xs font-semibold shadow-xs w-fit">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      Systems Operational
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-4 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <DollarSign className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-semibold">Subscription Run-Rate</span>
                      </div>
                      <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400">${metrics.revenue || 0}</div>
                      <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-1">Based on active plans (${metrics.revenue / 29 || 0} upgraded profiles)</p>
                    </div>

                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-4 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <Cpu className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#A78BFA]" />
                        <span className="font-semibold">API Compute Overhead</span>
                      </div>
                      <div className="text-xl font-bold text-[#7C4DEF] dark:text-[#A78BFA]">{metrics.apiUsage || 0} calls</div>
                      <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-1">Average processing compute across platform actions</p>
                    </div>

                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-4 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <Database className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        <span className="font-semibold">Database & Ledger</span>
                      </div>
                      <div className="text-xl font-bold text-blue-700 dark:text-blue-400">Supabase Synced</div>
                      <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-1">Real-time persistence and ledger integrity active</p>
                    </div>
                  </div>
                </div>

                {/* GAMIFICATION ADMIN CONSOLE */}
                <div className="rounded-2xl border border-[#E5DACE]/80 dark:border-[#2A2926] bg-gradient-to-b from-white to-[#FBF9F6] dark:from-[#1A1916] dark:to-[#161513] p-5 space-y-5 text-left shadow-[0_4px_20px_-4px_rgba(0,0,0,0.04)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
                  <div className="border-b border-[#E5DACE]/80 dark:border-[#2A2926] pb-3">
                    <div className="flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-[#7C4DEF] dark:text-[#A78BFA]" />
                      <h3 className="text-sm font-bold text-[#171613] dark:text-white">Gamification & Student Engagement</h3>
                    </div>
                    <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">Audit learner accomplishments, retention streaks, milestone awards, and rankings.</p>
                  </div>

                  {/* 4 Gamification metrics with 3D tactile containers */}
                  <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-3.5 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <Zap className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#A78BFA]" />
                        <span className="font-semibold">Total XP Awarded</span>
                      </div>
                      <div className="text-lg font-bold text-[#7C4DEF] dark:text-[#A78BFA]">{richMetrics.gamTotalXp || 0} XP</div>
                      <p className="text-[10px] text-[#8A867D] dark:text-[#A19D95] mt-0.5">Sum of active learner XP</p>
                    </div>

                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-3.5 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <Flame className="h-3.5 w-3.5 text-amber-500" />
                        <span className="font-semibold">Max Active Streak</span>
                      </div>
                      <div className="text-lg font-bold text-amber-600 dark:text-amber-400">{richMetrics.gamLongestStreak || 0} Days</div>
                      <p className="text-[10px] text-[#8A867D] dark:text-[#A19D95] mt-0.5">Peak retention streak</p>
                    </div>

                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-3.5 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <Award className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        <span className="font-semibold">Bonus Credits</span>
                      </div>
                      <div className="text-lg font-bold text-blue-700 dark:text-blue-400">{richMetrics.gamTotalCreditsRewarded || 0} Credits</div>
                      <p className="text-[10px] text-[#8A867D] dark:text-[#A19D95] mt-0.5">Level-up reward distributions</p>
                    </div>

                    <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] p-3.5 shadow-xs">
                      <div className="flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95] mb-1">
                        <BadgeCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-semibold">Badges Issued</span>
                      </div>
                      <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{richMetrics.gamTotalBadgesIssued || 0} Badges</div>
                      <p className="text-[10px] text-[#8A867D] dark:text-[#A19D95] mt-0.5">Collectible merits unlocked</p>
                    </div>
                  </div>

                  {/* Top Learners Leaderboard with 3D Rank Badges */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold text-[#171613] dark:text-white uppercase tracking-wider">Top Learners Leaderboard</h4>
                    <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#242320] shadow-xs">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#F0EFEC] dark:bg-[#1E1D1A] border-b border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] text-[11px] font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Rank</th>
                            <th className="py-2.5 px-3">Learner</th>
                            <th className="py-2.5 px-3">Level</th>
                            <th className="py-2.5 px-3">Active Streak</th>
                            <th className="py-2.5 px-3">Longest Streak</th>
                            <th className="py-2.5 px-3">Badges</th>
                            <th className="py-2.5 px-3 text-right">Total XP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333]">
                          {!richMetrics.leaderboard || richMetrics.leaderboard.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-6 text-center text-[#8A867D] dark:text-[#A19D95]">
                                No gamification activity found yet. Active student logins will generate rankings here!
                              </td>
                            </tr>
                          ) : (
                            richMetrics.leaderboard.map((learner: any, idx: number) => {
                              // Modern 3D rank badge styling
                              let rankBadge = (
                                <span className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-[#F0EFEC] dark:bg-[#1E1D1A] text-[#625F58] dark:text-[#A19D95] font-bold text-xs border border-[#E5DACE] dark:border-[#333]">
                                  #{idx + 1}
                                </span>
                              );
                              if (idx === 0) {
                                rankBadge = (
                                  <span className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 text-amber-950 font-black text-xs shadow-[0_2px_8px_rgba(245,158,11,0.4)] ring-1 ring-amber-300">
                                    #1
                                  </span>
                                );
                              } else if (idx === 1) {
                                rankBadge = (
                                  <span className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-gradient-to-b from-slate-200 to-slate-400 text-slate-900 font-black text-xs shadow-[0_2px_8px_rgba(148,163,184,0.4)] ring-1 ring-slate-300">
                                    #2
                                  </span>
                                );
                              } else if (idx === 2) {
                                rankBadge = (
                                  <span className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-gradient-to-b from-amber-600 to-amber-800 text-white font-black text-xs shadow-[0_2px_8px_rgba(217,119,6,0.4)] ring-1 ring-amber-600">
                                    #3
                                  </span>
                                );
                              }

                              return (
                                <tr key={learner.userId} className="hover:bg-[#F0EFEC]/60 dark:hover:bg-[#2A2926]/60 transition-colors">
                                  <td className="py-2.5 px-3">
                                    {rankBadge}
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-[#171613] dark:text-white">
                                    <div>
                                      <p>{learner.name}</p>
                                      <p className="text-[10px] text-[#8A867D] dark:text-[#A19D95] font-normal">{learner.email}</p>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-[#171613] dark:text-white">
                                    Level {learner.level}
                                  </td>
                                  <td className="py-2.5 px-3 text-amber-600 dark:text-amber-400 font-bold">
                                    <span className="inline-flex items-center gap-1">
                                      <Flame className="h-3.5 w-3.5 text-amber-500" />
                                      {learner.currentStreak} Days
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-[#625F58] dark:text-[#A19D95]">
                                    {learner.longestStreak} Days
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-[10px] text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800/40 dark:text-emerald-300 font-bold shadow-xs">
                                      <BadgeCheck className="h-3 w-3" />
                                      {learner.badgesCount} Badges
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-[#7C4DEF] dark:text-[#A78BFA] font-bold text-xs">
                                    {learner.xp} XP
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* INSTITUTES TAB (B2B ENTERPRISE MANAGEMENT) */}
            {adminTab === 'institutes' && (
              <div className="space-y-6 animate-fade-in text-xs text-left" id="admin-institutes-view">
                {/* Top Macro KPI Ribbon */}
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] shadow-xs">
                    <p className="text-[10px] uppercase font-bold text-[#8A867D] tracking-wider">Total Institutes</p>
                    <p className="text-xl font-black text-[#171613] dark:text-white mt-0.5">{b2bMetrics.totalInstitutes}</p>
                    <div className="flex items-center gap-1.5 mt-1.5 text-[10px] font-semibold">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{b2bMetrics.activeInstitutes} Active</span>
                      {b2bMetrics.suspendedInstitutes > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">{b2bMetrics.suspendedInstitutes} Suspended</span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] shadow-xs">
                    <p className="text-[10px] uppercase font-bold text-[#8A867D] tracking-wider">Enrolled Students</p>
                    <p className="text-xl font-black text-[#7C4DEF] mt-0.5">{b2bMetrics.totalStudents.toLocaleString('en-IN')}</p>
                    <p className="text-[10px] text-[#8A867D] mt-1">Across all organizations</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] shadow-xs">
                    <p className="text-[10px] uppercase font-bold text-[#8A867D] tracking-wider">Associated Faculty</p>
                    <p className="text-xl font-black text-[#171613] dark:text-white mt-0.5">{b2bMetrics.totalTeachers.toLocaleString('en-IN')}</p>
                    <p className="text-[10px] text-[#8A867D] mt-1">Active faculty seats</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] shadow-xs">
                    <p className="text-[10px] uppercase font-bold text-[#8A867D] tracking-wider">Institute Wallets</p>
                    <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">₹{b2bMetrics.totalWalletPoolInr.toLocaleString('en-IN')}</p>
                    <p className="text-[10px] text-[#8A867D] mt-1">Available balance pool</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] shadow-xs col-span-2 md:col-span-1">
                    <p className="text-[10px] uppercase font-bold text-[#8A867D] tracking-wider">Total Revenue</p>
                    <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-0.5">₹{b2bMetrics.totalRevenueCollectedInr.toLocaleString('en-IN')}</p>
                    <p className="text-[10px] text-[#8A867D] mt-1">All-time wallet deposits</p>
                  </div>
                </div>

                {/* Directory Container */}
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  {/* Toolbar */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-[#E5DACE] dark:border-[#333]">
                    <div>
                      <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-2">
                        <Building2 className="w-5 h-5 text-[#7C4DEF]" />
                        <span>Institutes Directory</span>
                      </h3>
                      <p className="text-xs text-[#8A867D]">
                        Super Admin control tower for multi-tenant institutes, pricing overrides, feature flags, and direct impersonation.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <div className="relative flex-1 sm:w-64">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#8A867D]" />
                        <input
                          type="text"
                          value={instituteSearch}
                          onChange={e => setInstituteSearch(e.target.value)}
                          placeholder="Search name, code, email..."
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] pl-8.5 pr-3 py-2 text-xs outline-none focus:border-[#7C4DEF]"
                        />
                      </div>

                      <select
                        value={instituteStatusFilter}
                        onChange={e => setInstituteStatusFilter(e.target.value as any)}
                        className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs outline-none cursor-pointer"
                      >
                        <option value="all">All Statuses ({institutesList.length})</option>
                        <option value="pending">Pending Approval ({institutesList.filter(i => i.status === 'pending').length})</option>
                        <option value="approved">Active / Approved Only</option>
                        <option value="suspended">Suspended Only</option>
                        <option value="rejected">Rejected Only ({institutesList.filter(i => i.status === 'rejected').length})</option>
                        <option value="verified">Verified Only</option>
                      </select>

                      <button
                        type="button"
                        onClick={handleSyncSupabaseCloud}
                        className="px-2.5 py-1.5 rounded-xl border border-[#7C4DEF]/30 bg-[#7C4DEF]/10 hover:bg-[#7C4DEF]/20 text-[#7C4DEF] font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        title="Force 2-Way Live Sync with Supabase Cloud"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingInstitutes ? 'animate-spin' : ''}`} />
                        <span className="hidden sm:inline">Sync Cloud</span>
                      </button>

                      <button
                        type="button"
                        onClick={fetchInstitutesList}
                        className="p-2 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#F0EFEC] dark:bg-[#2C2C2C] hover:bg-[#E5DACE] text-[#171613] dark:text-white cursor-pointer"
                        title="Refresh Institutes"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingInstitutes ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Pending Approval Alert Banner */}
                  {institutesList.filter(i => i.status === 'pending').length > 0 && (
                    <div className="mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300 dark:border-amber-900/60 flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                          <AlertCircle className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-bold text-xs text-[#171613] dark:text-white">
                            {institutesList.filter(i => i.status === 'pending').length} Institute Registration(s) Awaiting Review
                          </p>
                          <p className="text-[11px] text-[#8A867D]">
                            New institutes cannot access the dashboard until you verify and approve their application.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInstituteStatusFilter('pending')}
                        className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                      >
                        Review Pending
                      </button>
                    </div>
                  )}

                  {/* Global Default Rate & Batch Activation Threshold Banners */}
                  <div className="mb-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-1.5 font-mono">
                          <Wallet className="h-4 w-4 text-[#7C4DEF]" />
                          Global Default Per-Student Rate
                        </h4>
                        <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                          Standard platform billing rate applied dynamically to all institutes without a custom override.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-xs text-[#8A867D]">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="10"
                            value={globalStudentRate}
                            onChange={e => setGlobalStudentRate(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-24 pl-7 pr-2 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#181818] border border-[#E5DACE] dark:border-[#333] text-xs font-mono font-bold text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                          />
                        </div>
                        <span className="text-[11px] text-[#8A867D] font-mono">/ mo</span>
                        <button
                          onClick={handleSaveGlobalStudentRate}
                          disabled={savingPricingSettings || isReadOnly}
                          className={`px-3.5 py-2 rounded-xl text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 ${
                            isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer disabled:opacity-60'
                          }`}
                        >
                          {savingPricingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Save</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-1.5 font-mono">
                          <Building2 className="h-4 w-4 text-[#7C4DEF]" />
                          Global Batch Activation Threshold
                        </h4>
                        <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                          Default min students to activate a batch across all institutes (unless overridden per institute).
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          value={globalBatchMinStudents}
                          onChange={e => setGlobalBatchMinStudents(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-20 px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#181818] border border-[#E5DACE] dark:border-[#333] text-xs font-mono font-bold text-center text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                        <span className="text-[11px] text-[#8A867D] font-mono">students</span>
                        <button
                          onClick={handleSaveGlobalBatchThreshold}
                          disabled={savingBatchSettings || isReadOnly}
                          className={`px-3.5 py-2 rounded-xl text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 ${
                            isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer disabled:opacity-60'
                          }`}
                        >
                          {savingBatchSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Save Default</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Institutes Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#E5DACE] dark:border-[#333] text-[10px] uppercase tracking-wider text-[#8A867D] font-mono">
                          <th className="py-3 px-3">Institute / Code</th>
                          <th className="py-3 px-3">Director & Contact</th>
                          <th className="py-3 px-3">Enrolled</th>
                          <th className="py-3 px-3">Wallet Balance</th>
                          <th className="py-3 px-3">Per-Student Rate</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3 text-right">Super Admin Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5DACE]/60 dark:divide-[#333]">
                        {loadingInstitutes ? (
                          <tr>
                            <td colSpan={7} className="py-12 text-center text-[#8A867D]">
                              <div className="flex items-center justify-center gap-2">
                                <RefreshCw className="w-4 h-4 animate-spin text-[#7C4DEF]" />
                                <span>Loading institute directory...</span>
                              </div>
                            </td>
                          </tr>
                        ) : institutesList.filter(inst => {
                            if (instituteStatusFilter === 'pending' && inst.status !== 'pending') return false;
                            if (instituteStatusFilter === 'approved' && inst.status !== 'approved') return false;
                            if (instituteStatusFilter === 'suspended' && inst.status !== 'suspended') return false;
                            if (instituteStatusFilter === 'rejected' && inst.status !== 'rejected') return false;
                            if (instituteStatusFilter === 'verified' && !inst.isVerified) return false;
                            if (instituteSearch.trim()) {
                              const q = instituteSearch.toLowerCase();
                              return (
                                inst.name?.toLowerCase().includes(q) ||
                                inst.code?.toLowerCase().includes(q) ||
                                inst.ownerName?.toLowerCase().includes(q) ||
                                inst.contactEmail?.toLowerCase().includes(q) ||
                                inst.contactPhone?.toLowerCase().includes(q)
                              );
                            }
                            return true;
                          }).length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-12 text-center text-[#8A867D]">
                              No institutes matching your search or filters.
                            </td>
                          </tr>
                        ) : (
                          institutesList
                            .filter(inst => {
                              if (instituteStatusFilter === 'pending' && inst.status !== 'pending') return false;
                              if (instituteStatusFilter === 'approved' && inst.status !== 'approved') return false;
                              if (instituteStatusFilter === 'suspended' && inst.status !== 'suspended') return false;
                              if (instituteStatusFilter === 'rejected' && inst.status !== 'rejected') return false;
                              if (instituteStatusFilter === 'verified' && !inst.isVerified) return false;
                              if (instituteSearch.trim()) {
                                const q = instituteSearch.toLowerCase();
                                return (
                                  inst.name?.toLowerCase().includes(q) ||
                                  inst.code?.toLowerCase().includes(q) ||
                                  inst.ownerName?.toLowerCase().includes(q) ||
                                  inst.contactEmail?.toLowerCase().includes(q) ||
                                  inst.contactPhone?.toLowerCase().includes(q)
                                );
                              }
                              return true;
                            })
                            .map((inst: any) => (
                              <tr key={inst.id} className="hover:bg-[#FCF8F5] dark:hover:bg-[#252525] transition-colors">
                                <td className="py-3.5 px-3">
                                  <div className="flex items-center gap-2.5">
                                    <div
                                      className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-2xs"
                                      style={{ backgroundColor: inst.primaryColor || '#7C4DEF' }}
                                    >
                                      {inst.code?.slice(0, 2) || inst.name.slice(0, 2).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => handleOpenInstituteManage(inst)}
                                          className="font-bold text-[#171613] dark:text-white hover:underline text-left cursor-pointer"
                                        >
                                          {inst.name}
                                        </button>
                                        {inst.isVerified && (
                                          <span title="Verified Institute" className="inline-flex">
                                            <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-mono text-[10px] text-[#8A867D] block">
                                        Code: {inst.code}
                                      </span>
                                    </div>
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="text-xs">
                                    <span className="font-semibold text-[#171613] dark:text-white block">{inst.ownerName || 'Director'}</span>
                                    <a 
                                      href={`mailto:${inst.contactEmail}`}
                                      className="text-[11px] text-[#8A867D] hover:text-[#7C4DEF] hover:underline block truncate max-w-xs"
                                      title={`Email ${inst.contactEmail}`}
                                    >
                                      {inst.contactEmail}
                                    </a>
                                    {inst.contactPhone && (
                                      <a 
                                        href={`tel:${inst.contactPhone}`}
                                        className="text-[10px] text-[#8A867D] hover:text-[#7C4DEF] hover:underline font-mono block"
                                        title={`Call ${inst.contactPhone}`}
                                      >
                                        {inst.contactPhone}
                                      </a>
                                    )}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                                    <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 font-bold">
                                      {inst.studentCount} Students
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 font-semibold">
                                      {inst.teacherCount} Teachers
                                    </span>
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 font-mono">
                                  <span className={`font-bold text-sm ${inst.walletBalanceInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                                    ₹{Number(inst.walletBalanceInr || 0).toLocaleString('en-IN')}
                                  </span>
                                  {inst.overdraftLimitInr > 0 && (
                                    <span className="text-[10px] text-[#8A867D] block font-sans">
                                      Overdraft: ₹{inst.overdraftLimitInr}
                                    </span>
                                  )}
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="text-xs font-semibold text-[#171613] dark:text-white">
                                    ₹{inst.pricing?.pricePerStudentPerMonthInr || globalStudentRate}
                                    <span className="text-[10px] text-[#8A867D] font-normal"> / student / mo</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-[#8A867D] block">
                                    {inst.pricing?.hasCustomRate ? (
                                      <span className="text-[#7C4DEF] font-bold">Custom Rate</span>
                                    ) : (
                                      <span>Default (₹{globalStudentRate})</span>
                                    )}
                                    {' • '}
                                    {inst.pricing?.billingBasis === 'active_enrolled' ? 'Active only' : 'All enrolled'}
                                  </span>
                                </td>

                                <td className="py-3.5 px-3">
                                  {inst.status === 'approved' ? (
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                                      Active
                                    </span>
                                  ) : inst.status === 'suspended' ? (
                                    <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 text-[10px] font-bold inline-flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600"></span>
                                      Suspended
                                    </span>
                                  ) : inst.status === 'rejected' ? (
                                    <span
                                      className="px-2.5 py-1 rounded-full bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-help"
                                      title={inst.rejectionReason || 'Registration rejected'}
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-500"></span>
                                      Rejected
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-1 animate-pulse">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                                      Pending Review
                                    </span>
                                  )}
                                </td>

                                <td className="py-3.5 px-3 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {inst.status === 'pending' ? (
                                      <>
                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={() => handleApproveInstitute(inst)}
                                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                          title="Approve registration and activate institute portal"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                          <span>Approve</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={() => handleRejectInstitute(inst)}
                                          className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                          title="Reject registration"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                          <span>Reject</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenInstituteManage(inst)}
                                          className="p-1.5 rounded-xl border border-[#E5DACE] dark:border-[#333] hover:bg-[#F0EFEC] dark:hover:bg-[#2C2C2C] text-[#171613] dark:text-white cursor-pointer transition-colors"
                                          title="View Institute Details"
                                        >
                                          <Sliders className="w-3.5 h-3.5 text-[#7C4DEF]" />
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenInstituteManage(inst)}
                                          className="px-2.5 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#333] hover:bg-[#F0EFEC] dark:hover:bg-[#2C2C2C] text-[#171613] dark:text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                        >
                                          <Sliders className="w-3.5 h-3.5 text-[#7C4DEF]" />
                                          <span>Manage</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => handleImpersonateInstitute(inst.id)}
                                          className="px-2.5 py-1.5 rounded-xl bg-[#7C4DEF]/10 hover:bg-[#7C4DEF]/20 text-[#7C4DEF] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                                          title="1-Click Login as Director"
                                        >
                                          <span>Inspect</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </button>

                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={() => handleQuickToggleStatus(inst)}
                                          className={`p-1.5 rounded-xl border text-[11px] transition-colors ${
                                            isReadOnly ? 'opacity-50 cursor-not-allowed border-[#E5DACE]' :
                                            inst.status === 'approved'
                                              ? 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer'
                                              : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer'
                                          }`}
                                          title={isReadOnly ? 'Audit Mode: Status change disabled' : inst.status === 'approved' ? 'Suspend Institute' : 'Reactivate Institute'}
                                        >
                                          {inst.status === 'approved' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                        </button>

                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={() => handleDeleteInstitute(inst)}
                                          className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                                          title="Permanently Delete Institute"
                                        >
                                          <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* MODAL: SUPER ADMIN INSTITUTE DETAIL & GOVERNANCE DRAWER */}
                {selectedInstitute && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
                    <div className="relative w-full max-w-3xl bg-white dark:bg-[#1E1E1E] rounded-3xl shadow-2xl border border-[#E5DACE] dark:border-[#333] overflow-hidden my-6">
                      {/* Modal Top Header */}
                      <div className="p-5 border-b border-[#E5DACE] dark:border-[#333] bg-[#FAF7F2] dark:bg-[#252525] flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-white shadow-xs text-sm"
                            style={{ backgroundColor: selectedInstitute.primaryColor || '#7C4DEF' }}
                          >
                            {selectedInstitute.code?.slice(0, 2) || 'IN'}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-bold text-base text-[#171613] dark:text-white">
                                {selectedInstitute.name}
                              </h3>
                              {selectedInstitute.isVerified && (
                                <BadgeCheck className="w-4 h-4 text-blue-600" />
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-[#E9DFFF] text-[#7C4DEF] font-mono text-[10px] font-bold">
                                {selectedInstitute.code}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8A867D]">
                              Director: {selectedInstitute.ownerName} (<a href={`mailto:${selectedInstitute.contactEmail}`} className="hover:underline text-[#7C4DEF]">{selectedInstitute.contactEmail}</a>)
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleImpersonateInstitute(selectedInstitute.id)}
                            className="px-3 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                          >
                            <span>Open Director Portal</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => handleDeleteInstitute(selectedInstitute)}
                            className="px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                            title="Delete this institute permanently from cloud database and cache"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Institute</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedInstitute(null)}
                            className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#8A867D] hover:text-[#171613] dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                      </div>

                      {/* Modal Sub-Tabs */}
                      <div className="flex items-center gap-1 px-5 pt-3 border-b border-[#E5DACE] dark:border-[#333] overflow-x-auto bg-white dark:bg-[#1E1E1E]">
                        {[
                          { id: 'overview', label: 'General & Status' },
                          { id: 'pricing', label: 'Pricing & Wallet' },
                          { id: 'features', label: 'Feature Flags & AI' },
                          { id: 'members', label: `Members (${instMembers.length})` },
                          { id: 'danger', label: 'Credentials & Danger' }
                        ].map(t => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setInstManageTab(t.id as any)}
                            className={`px-3.5 py-2.5 font-bold text-xs border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                              instManageTab === t.id
                                ? 'border-[#7C4DEF] text-[#7C4DEF]'
                                : 'border-transparent text-[#8A867D] hover:text-[#171613] dark:hover:text-white'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      {/* Tab 1: General & Status */}
                      {instManageTab === 'overview' && (
                        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                Institute Official Name
                              </label>
                              <input
                                type="text"
                                value={selectedInstitute.name}
                                onChange={e => setSelectedInstitute({ ...selectedInstitute, name: e.target.value })}
                                className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                Short Institute Code
                              </label>
                              <input
                                type="text"
                                value={selectedInstitute.code}
                                onChange={e => setSelectedInstitute({ ...selectedInstitute, code: e.target.value.toUpperCase() })}
                                className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs font-mono outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                Account Operational Status
                              </label>
                              <select
                                value={selectedInstitute.status}
                                onChange={e => setSelectedInstitute({ ...selectedInstitute, status: e.target.value })}
                                className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs outline-none"
                              >
                                <option value="approved">Approved & Active (Normal Operations)</option>
                                <option value="suspended">Suspended (Access Frozen)</option>
                                <option value="pending">Pending Approval</option>
                                <option value="rejected">Rejected</option>
                              </select>
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="block text-[10px] font-bold uppercase text-[#8A867D]">
                                  Batch Activation Threshold
                                </label>
                                {editMinBatchThreshold !== '' ? (
                                  <button
                                    type="button"
                                    onClick={() => setEditMinBatchThreshold('')}
                                    className="text-[10px] font-semibold text-[#7C4DEF] hover:underline cursor-pointer"
                                  >
                                    Use Global Default ({globalBatchMinStudents})
                                  </button>
                                ) : (
                                  <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                                    Inheriting Global ({globalBatchMinStudents})
                                  </span>
                                )}
                              </div>
                              <input
                                type="number"
                                min={1}
                                max={1000}
                                placeholder={`Global Default (${globalBatchMinStudents})`}
                                value={editMinBatchThreshold}
                                onChange={e => {
                                  const val = e.target.value.trim();
                                  setEditMinBatchThreshold(val === '' ? '' : Math.max(1, Number(val) || 1));
                                }}
                                className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs font-mono outline-none"
                              />
                              <span className="text-[10px] text-[#8A867D]">
                                {editMinBatchThreshold === ''
                                  ? `Using Platform Global Default (${globalBatchMinStudents} students). Enter a number to set an individual override.`
                                  : `Custom institute override: ${editMinBatchThreshold} student(s) (Platform Default: ${globalBatchMinStudents})`}
                              </span>
                            </div>
                          </div>

                          <div className="p-4 rounded-2xl bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] flex items-center justify-between">
                            <div>
                              <span className="font-bold text-xs text-[#171613] dark:text-white block">
                                Verified Institute Badge
                              </span>
                              <span className="text-[11px] text-[#8A867D]">
                                Grants a blue verified badge on student certificates, exam lobbies and reports.
                              </span>
                            </div>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedInstitute.isVerified)}
                              onChange={e => setSelectedInstitute({ ...selectedInstitute, isVerified: e.target.checked })}
                              className="h-5 w-5 accent-[#7C4DEF] cursor-pointer"
                            />
                          </div>

                          <div className="pt-2 flex justify-end">
                            <button
                              type="button"
                              disabled={savingInstConfig || isReadOnly}
                              onClick={handleSaveInstituteConfig}
                              className={`px-5 py-2.5 rounded-xl text-white font-bold text-xs shadow-xs transition-all ${
                                isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                              }`}
                            >
                              {savingInstConfig ? 'Saving...' : 'Save General Settings'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Tab 2: Pricing & Wallet */}
                      {instManageTab === 'pricing' && (
                        <div className="p-6 space-y-5 max-h-[65vh] overflow-y-auto">
                          {/* Pricing Overrides */}
                          <div className="space-y-4">
                            <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white">
                              Dynamic Per-Student Rate & Billing Override
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                  Rate (₹ / Student / Month)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step={10}
                                  value={editPriceRate}
                                  onChange={e => setEditPriceRate(Number(e.target.value))}
                                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs font-mono font-bold outline-none"
                                />
                                <span className="text-[10px] text-[#8A867D]">Global platform default is ₹{globalStudentRate}/mo</span>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                  Billing Basis
                                </label>
                                <select
                                  value={editBillingBasis}
                                  onChange={e => setEditBillingBasis(e.target.value as any)}
                                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs outline-none"
                                >
                                  <option value="active_enrolled">Active Enrolled Only</option>
                                  <option value="all_enrolled">All Enrolled Students</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                  Overdraft Credit Limit (₹)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step={500}
                                  value={editOverdraftLimit}
                                  onChange={e => setEditOverdraftLimit(Number(e.target.value))}
                                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 text-xs font-mono outline-none"
                                />
                                <span className="text-[10px] text-[#8A867D]">Allowed negative balance</span>
                              </div>
                            </div>

                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={savingInstConfig || isReadOnly}
                                onClick={handleSaveInstituteConfig}
                                className={`px-4 py-2 rounded-xl text-white font-bold text-xs ${
                                  isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                                }`}
                              >
                                {savingInstConfig ? 'Saving...' : 'Update Pricing Rules'}
                              </button>
                            </div>
                          </div>

                          <div className="border-t border-[#E5DACE] dark:border-[#333] pt-5 space-y-4">
                            <div className="flex items-center justify-between">
                              <div>
                                <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white">
                                  Manual Wallet Adjuster
                                </h4>
                                <p className="text-[11px] text-[#8A867D]">
                                  Credit promotional bonus or debit balance with platform audit log.
                                </p>
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] text-[#8A867D] block">Current Balance</span>
                                <span className="text-base font-black text-emerald-600 font-mono">
                                  ₹{Number(selectedInstitute.walletBalanceInr || 0).toLocaleString('en-IN')}
                                </span>
                              </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                    Adjustment Action
                                  </label>
                                  <div className="grid grid-cols-2 gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setWalletAdjType('credit')}
                                      className={`py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                        walletAdjType === 'credit'
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-white border-[#E5DACE]'
                                      }`}
                                    >
                                      + Credit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setWalletAdjType('debit')}
                                      className={`py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                        walletAdjType === 'debit'
                                          ? 'bg-rose-600 text-white border-rose-600'
                                          : 'bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-white border-[#E5DACE]'
                                      }`}
                                    >
                                      - Debit
                                    </button>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                    Amount (₹ INR)
                                  </label>
                                  <input
                                    type="number"
                                    min={100}
                                    step={500}
                                    value={walletAdjAmount}
                                    onChange={e => setWalletAdjAmount(Number(e.target.value))}
                                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] px-3 py-2 text-xs font-mono font-bold outline-none"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-[#8A867D] mb-1">
                                    Audit Reason
                                  </label>
                                  <input
                                    type="text"
                                    value={walletAdjReason}
                                    onChange={e => setWalletAdjReason(e.target.value)}
                                    placeholder="e.g. Promotional pilot bonus"
                                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] px-3 py-2 text-xs outline-none"
                                  />
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={walletAdjLoading || isReadOnly}
                                onClick={handleExecuteWalletAdjustment}
                                className={`w-full py-2.5 rounded-xl text-white font-bold text-xs shadow-xs transition-all ${
                                  isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' :
                                  walletAdjType === 'credit' ? 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer' : 'bg-rose-600 hover:bg-rose-700 cursor-pointer'
                                }`}
                              >
                                {walletAdjLoading ? 'Processing...' : `Confirm & Apply ${walletAdjType === 'credit' ? '+₹' : '-₹'}${walletAdjAmount} to Institute Wallet`}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Tab 3: Feature Flags & AI Tools */}
                      {instManageTab === 'features' && (
                        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
                          <div>
                            <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white">
                              Dynamic Module Entitlements
                            </h4>
                            <p className="text-[11px] text-[#8A867D]">
                              Enable or disable specific AI tools and branding permissions for this institute.
                            </p>
                          </div>

                          <div className="space-y-2.5">
                            {[
                              { key: 'enableAiNotes', title: 'AI Study Notes Generator', desc: 'Allow teachers & institute to generate comprehensive study notes from PDFs & lectures' },
                              { key: 'enableHandwrittenNotes', title: 'AI Handwritten Notes Engine', desc: 'Render notes in realistic handwritten style with diagrams' },
                              { key: 'enableTestMaker', title: 'Institute Test Maker & Exam Engine', desc: 'Create scheduled & instant MCQ exams with 10-minute late entry windows' },
                              { key: 'enableMasterQuiz', title: 'Master Quiz & Waiting Lobby', desc: 'Live participant lobby with realtime score evaluation and shuffling' },
                              { key: 'enableMindMaps', title: 'AI Mind Maps Generator', desc: 'Generate visual interactive concept graphs from uploaded syllabus' },
                              { key: 'enableFlashcards', title: 'AI Flashcards & Spaced Retention', desc: 'Generate review decks with spaced repetition' },
                              { key: 'removeWatermark', title: '100% White-Label (Remove Watermark)', desc: 'Hides "Powered by EliteLearnX" across student portals, exams, and exported PDFs' }
                            ].map(item => (
                              <label
                                key={item.key}
                                className="p-3.5 rounded-2xl bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] flex items-center justify-between cursor-pointer hover:border-[#8A867D] transition-colors"
                              >
                                <div className="pr-4">
                                  <span className="font-bold text-xs text-[#171613] dark:text-white block">
                                    {item.title}
                                  </span>
                                  <span className="text-[11px] text-[#8A867D] block">
                                    {item.desc}
                                  </span>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={Boolean(editFeatureFlags[item.key])}
                                  onChange={e => setEditFeatureFlags({ ...editFeatureFlags, [item.key]: e.target.checked })}
                                  className="h-5 w-5 accent-[#7C4DEF] cursor-pointer shrink-0"
                                />
                              </label>
                            ))}

                            <label className="p-3.5 rounded-2xl bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] flex items-center justify-between cursor-pointer hover:border-[#8A867D] transition-colors">
                              <div className="pr-4">
                                <span className="font-bold text-xs text-[#171613] dark:text-white block">
                                  Allow Personal AI Notes
                                </span>
                                <span className="text-[11px] text-[#8A867D] block">
                                  Permits institute students to generate personal private study notes charged against institute wallet.
                                </span>
                              </div>
                              <input
                                type="checkbox"
                                checked={editAllowStudentB2c}
                                onChange={e => setEditAllowStudentB2c(e.target.checked)}
                                className="h-5 w-5 accent-[#7C4DEF] cursor-pointer shrink-0"
                              />
                            </label>
                          </div>

                          <div className="pt-2 flex justify-end">
                            <button
                              type="button"
                              disabled={savingInstConfig || isReadOnly}
                              onClick={handleSaveInstituteConfig}
                              className={`px-5 py-2.5 rounded-xl text-white font-bold text-xs shadow-xs transition-all ${
                                isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                              }`}
                            >
                              {savingInstConfig ? 'Saving...' : 'Save Feature Entitlements'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Tab 4: Member Directory Audit */}
                      {instManageTab === 'members' && (
                        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white">
                                Enrolled Faculty & Students Audit
                              </h4>
                              <p className="text-[11px] text-[#8A867D]">
                                Platform audit of all member accounts associated with this tenant.
                              </p>
                            </div>
                            <span className="px-3 py-1 rounded-full bg-[#E9DFFF] text-[#7C4DEF] text-xs font-mono font-bold">
                              {instMembers.length} Total Members
                            </span>
                          </div>

                          <div className="overflow-x-auto border border-[#E5DACE] dark:border-[#333] rounded-2xl">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-[#FAF7F2] dark:bg-[#252525] border-b border-[#E5DACE] dark:border-[#333] text-[10px] uppercase font-mono text-[#8A867D]">
                                <tr>
                                  <th className="py-2.5 px-3">Member Name</th>
                                  <th className="py-2.5 px-3">Role</th>
                                  <th className="py-2.5 px-3">Login ID / Email</th>
                                  <th className="py-2.5 px-3">Joined</th>
                                  <th className="py-2.5 px-3 text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E5DACE]/60 dark:divide-[#333]">
                                {loadingMembers ? (
                                  <tr>
                                    <td colSpan={5} className="py-8 text-center text-[#8A867D]">
                                      Loading members...
                                    </td>
                                  </tr>
                                ) : instMembers.length === 0 ? (
                                  <tr>
                                    <td colSpan={5} className="py-8 text-center text-[#8A867D]">
                                      No enrolled members in this institute yet.
                                    </td>
                                  </tr>
                                ) : (
                                  instMembers.map((m: any) => (
                                    <tr key={m.id} className="hover:bg-[#FCF8F5] dark:hover:bg-[#252525]">
                                      <td className="py-2.5 px-3 font-semibold text-[#171613] dark:text-white">
                                        {m.name}
                                      </td>
                                      <td className="py-2.5 px-3">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          m.role === 'teacher'
                                            ? 'bg-blue-100 text-blue-800'
                                            : m.role === 'institute_student'
                                            ? 'bg-purple-100 text-purple-800'
                                            : 'bg-zinc-100 text-zinc-800'
                                        }`}>
                                          {m.role === 'teacher' ? 'Faculty' : m.role === 'institute_student' ? 'Student' : m.role}
                                        </span>
                                      </td>
                                      <td className="py-2.5 px-3 font-mono text-[11px]">
                                        {m.loginId && <span className="font-bold text-[#7C4DEF] block">{m.loginId}</span>}
                                        <span className="text-[#8A867D]">{m.email}</span>
                                      </td>
                                      <td className="py-2.5 px-3 text-[#8A867D] text-[10px] font-mono">
                                        {new Date(m.joinedAt).toLocaleDateString()}
                                      </td>
                                      <td className="py-2.5 px-3 text-right">
                                        {m.role === 'institute_admin' ? (
                                          <span className="text-[10px] font-mono text-[#8A867D]">Director</span>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={isReadOnly}
                                            onClick={() => handleRemoveMember(m)}
                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-rose-600 border border-rose-200 dark:border-rose-900/50 transition-colors ${
                                              isReadOnly ? 'opacity-40 cursor-not-allowed' : 'hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer'
                                            }`}
                                            title={isReadOnly ? "Audit Mode: Member deletion disabled" : `Permanently delete ${m.role === 'teacher' ? 'teacher' : 'student'}`}
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            <span>Delete</span>
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Tab 5: Credentials & Danger Zone */}
                      {instManageTab === 'danger' && (
                        <div className="p-6 space-y-6 max-h-[65vh] overflow-y-auto">
                          {/* Director Password Reset */}
                          <div className="p-5 rounded-2xl bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] space-y-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-2">
                                <Lock className="w-4 h-4 text-[#7C4DEF]" />
                                <span>Reset Director / Admin Password</span>
                              </h4>
                              <p className="text-[11px] text-[#8A867D]">
                                Set a direct new password for the Director account ({selectedInstitute.contactEmail}) without requiring email OTP.
                              </p>
                            </div>

                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={newDirectorPass}
                                onChange={e => setNewDirectorPass(e.target.value)}
                                placeholder="Min 8 chars, 1 uppercase, 1 digit, 1 special char"
                                className="flex-1 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] px-3.5 py-2 text-xs font-mono outline-none"
                              />
                              <button
                                type="button"
                                disabled={resetPassLoading || isReadOnly}
                                onClick={handleResetDirectorPassword}
                                className={`px-4 py-2 rounded-xl text-white font-bold text-xs shadow-xs transition-all ${
                                  isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                                }`}
                              >
                                {resetPassLoading ? 'Updating...' : 'Set Password'}
                              </button>
                            </div>
                            <p className="text-[10px] text-zinc-500 font-mono mt-1">{STRONG_PASSWORD_HINT}</p>
                          </div>

                          {/* Danger Zone */}
                          <div className="p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 space-y-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-2">
                                <ShieldAlert className="w-4 h-4" />
                                <span>Danger Zone: Permanent Deletion</span>
                              </h4>
                              <p className="text-[11px] text-rose-600/90 dark:text-rose-300">
                                Permanently wipe "{selectedInstitute.name}", including all student and faculty records, exam results, and study materials. This action is irreversible.
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => handleDeleteInstituteFromPlatform(selectedInstitute.id, selectedInstitute.name)}
                              className={`px-4 py-2.5 rounded-xl text-white font-bold text-xs shadow-xs transition-all ${
                                isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-rose-600 hover:bg-rose-700 cursor-pointer'
                              }`}
                            >
                              Permanently Delete This Institute
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* USERS TAB */}
            {adminTab === 'users' && (
              <div className="space-y-6 animate-fade-in text-xs text-left" id="admin-users-view">
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                      <h3 className="text-base font-bold text-[#171613] dark:text-white">Interactive User Directory</h3>
                      <p className="text-[#625F58] dark:text-[#A19D95] text-xs mt-0.5">Manage users, grant/deduct credits, change subscription plans, or disable accounts.</p>
                    </div>

                    <div className="relative w-full sm:w-72 shrink-0">
                      <Search className="h-4 w-4 text-[#766C78] dark:text-[#A19D95] absolute left-3 top-2.5" />
                      <input 
                        type="text" 
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search by name or email..."
                        className="w-full bg-[#fcf8f5] dark:bg-[#252525] rounded-xl border border-[#E5DACE] dark:border-[#333] py-2 pl-9 pr-4 text-xs text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  </div>

                  {loadingUsers ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95] flex flex-col items-center justify-center gap-2">
                      <div className="h-5 w-5 border-2 border-[#7C4DEF] border-t-transparent rounded-full animate-spin" />
                      Loading user records from Supabase...
                    </div>
                  ) : filteredUsers.length === 0 ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95]">
                      No users match the search terms.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E]">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#F0EFEC] dark:bg-[#252525] border-b border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] font-mono text-[10px]">
                          <tr>
                            <th className="p-3">User Profile</th>
                            <th className="p-3">Role & Affiliation</th>
                            <th className="p-3">Sub Tier</th>
                            <th className="p-3">Wallet</th>
                            <th className="p-3">Feature Counts (Notes / Quiz / Maps / Decks)</th>
                            <th className="p-3">Registered At</th>
                            <th className="p-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333]">
                          {filteredUsers.map((u) => {
                            const isEditing = editingUserId === u.id;
                            const isSuspended = u.isSuspended || false;
                            
                            return (
                              <tr key={u.id} className={`hover:bg-[#F0EFEC] dark:hover:bg-[#252525] transition-colors ${isSuspended ? 'bg-[#FBE8E6]/40 dark:bg-rose-950/20 opacity-80' : ''}`}>
                                <td className="p-3">
                                  <div className="font-bold text-[#171613] dark:text-white">{u.name || 'Student Profile'}</div>
                                  <div className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-mono">{u.email}</div>
                                </td>

                                <td className="p-3">
                                  <div className="flex flex-col gap-1 items-start">
                                    {/* Role Badge */}
                                    {u.roleType === 'super_admin' ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700">
                                        <Shield className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400" />
                                        Super Admin {u.accessLevel === 'read_only' ? '(Audit)' : '(Full)'}
                                      </span>
                                    ) : u.roleType === 'institute_admin' ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-300 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-700">
                                        <GraduationCap className="h-2.5 w-2.5 text-[#7C4DEF]" />
                                        Institute Admin
                                      </span>
                                    ) : u.roleType === 'teacher' ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-700">
                                        <GraduationCap className="h-2.5 w-2.5 text-blue-600" />
                                        Teacher
                                      </span>
                                    ) : u.roleType === 'institute_student' ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-300 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-700">
                                        <UserIcon className="h-2.5 w-2.5 text-indigo-600" />
                                        Institute Student
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F0EFEC] text-[#625F58] border border-[#E5DACE] dark:bg-[#252525] dark:text-[#A19D95] dark:border-[#333]">
                                        <UserIcon className="h-2.5 w-2.5 text-[#625F58] dark:text-[#A19D95]" />
                                        Normal User
                                      </span>
                                    )}

                                    {/* Affiliation Pill */}
                                    <span className={`text-[10px] font-mono font-medium px-1.5 py-0.5 rounded ${
                                      u.affiliation && u.affiliation !== 'B2C'
                                        ? 'bg-[#7C4DEF]/10 text-[#7C4DEF] dark:text-[#C4B5FD] border border-[#7C4DEF]/30 font-bold'
                                        : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#8A867D] dark:text-[#A19D95]'
                                    }`}>
                                      {u.affiliation && u.affiliation !== 'B2C' ? u.affiliation : 'B2C'}
                                    </span>
                                  </div>
                                </td>
                                
                                <td className="p-3">
                                  <select
                                    value={u.plan}
                                    disabled={isReadOnly}
                                    onChange={(e) => handleUserAction(u.id, 'assign-plan', e.target.value)}
                                    className="bg-[#fcf5f8] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] text-[10px] rounded px-2 py-1 text-[#171613] dark:text-white font-bold font-sans cursor-pointer focus:border-[#7C4DEF] outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                                  >
                                    <option value="Free">Free Tier</option>
                                    <option value="Monthly">Monthly Premium</option>
                                    <option value="Yearly">Yearly Pro</option>
                                    <option value="Lifetime">Lifetime Elite</option>
                                  </select>
                                </td>

                                <td className="p-3">
                                  <div className="flex items-center gap-1.5">
                                    <strong className="text-[#171613] dark:text-white font-mono text-sm">{u.creditsRemaining ?? 0}</strong>
                                    <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] font-mono uppercase">Remaining</span>
                                  </div>
                                </td>

                                <td className="p-3">
                                  <div className="flex gap-2 font-mono text-[10px] text-[#171613] dark:text-white">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white border border-[#E5DACE] dark:border-[#333]" title="Notes count">
                                      <FileText className="h-3 w-3 text-[#7C4DEF] dark:text-[#A78BFA]" /> {u.totalNotes ?? 0}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white border border-[#E5DACE] dark:border-[#333]" title="Practice tests">
                                      <HelpCircle className="h-3 w-3 text-sky-600 dark:text-sky-400" /> {u.totalQuiz ?? 0}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white border border-[#E5DACE] dark:border-[#333]" title="Mind maps">
                                      <Network className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> {u.totalMindMaps ?? 0}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white border border-[#E5DACE] dark:border-[#333]" title="Flashcards">
                                      <Layers className="h-3 w-3 text-amber-600 dark:text-amber-400" /> {u.totalFlashcards ?? 0}
                                    </span>
                                  </div>
                                </td>

                                <td className="p-3 font-mono text-[#625F58] dark:text-[#A19D95] text-[10px]">
                                  {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'}
                                </td>

                                <td className="p-3 text-right">
                                  {isEditing ? (
                                    <div className="flex items-center justify-end gap-1.5 animate-fade-in">
                                      <input
                                        type="number"
                                        value={creditChangeVal || ''}
                                        onChange={(e) => setCreditChangeVal(parseInt(e.target.value) || 0)}
                                        placeholder="±Qty"
                                        className="w-16 bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] text-center rounded px-1.5 py-1 text-xs text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                                      />
                                      <button
                                        onClick={() => handleUpdateCredits(u.id, creditChangeVal)}
                                        className="bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold px-2.5 py-1 rounded text-[10px] cursor-pointer shadow-xs transition"
                                      >
                                        Save
                                      </button>
                                      <button
                                        onClick={() => { setEditingUserId(null); setCreditChangeVal(0); }}
                                        className="bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white hover:bg-[#E5DACE] dark:hover:bg-[#333] border border-[#E5DACE] dark:border-[#333] px-2 py-1 rounded text-[10px] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        onClick={() => openRoleModal(u)}
                                        className="px-2.5 py-1 bg-[#7C4DEF]/10 hover:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#A78BFA] font-bold border border-[#7C4DEF]/30 rounded-lg text-[10px] cursor-pointer transition shadow-xs flex items-center gap-1"
                                        title={isReadOnly ? "View role details (Audit mode)" : "Assign or modify user system role and permissions"}
                                      >
                                        <Shield className="h-3 w-3" />
                                        Role & Access
                                      </button>

                                      <button
                                        disabled={isReadOnly}
                                        onClick={() => { setEditingUserId(u.id); setCreditChangeVal(0); }}
                                        className="px-2.5 py-1 bg-[#F0EFEC] dark:bg-[#252525] hover:bg-[#E5DACE] dark:hover:bg-[#333] text-[#171613] dark:text-white font-bold border border-[#E5DACE] dark:border-[#333] rounded-lg text-[10px] cursor-pointer transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                                        title={isReadOnly ? "Audit Mode: Wallet adjustments disabled" : "Adjust user credits"}
                                      >
                                        Adjust Wallet
                                      </button>

                                      <button
                                        disabled={isReadOnly}
                                        onClick={() => handleUserAction(u.id, isSuspended ? 'activate' : 'suspend')}
                                        className={`px-2.5 py-1 border rounded-lg text-[10px] font-bold transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed ${isSuspended ? 'bg-[#DCEDE2] dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-200' : 'bg-[#FBE8E6] dark:bg-rose-950/40 text-[#B42318] dark:text-rose-300 border-red-200 dark:border-rose-900/40 hover:bg-red-100'} ${isReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                                        title={isReadOnly ? "Audit Mode: Account status changes disabled" : undefined}
                                      >
                                        {isSuspended ? 'Activate User' : 'Suspend Account'}
                                      </button>

                                      <button
                                        disabled={isReadOnly}
                                        onClick={() => handleUserAction(u.id, 'delete')}
                                        className="text-[#625F58] dark:text-[#A19D95] hover:text-[#B42318] dark:hover:text-rose-400 p-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                        title={isReadOnly ? "Audit Mode: User deletion disabled" : "Delete study profile permanently"}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Dynamic Role & Access Management Modal */}
                  {roleModalUser && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
                      <div className="bg-white dark:bg-[#1E1E1E] rounded-2xl border border-[#E5DACE] dark:border-[#333] shadow-2xl max-w-lg w-full p-6 text-left animate-fade-in space-y-5">
                        
                        {/* Header */}
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="p-2.5 rounded-xl bg-[#7C4DEF]/10 text-[#7C4DEF] dark:text-[#A78BFA]">
                              <ShieldCheck className="h-5 w-5" />
                            </div>
                            <div>
                              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Role & Access Control</h3>
                              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                                Manage system permissions and institutional affiliations
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => !savingRole && setRoleModalUser(null)}
                            className="text-[#8A867D] hover:text-[#171613] dark:hover:text-white cursor-pointer p-1"
                          >
                            <XCircle className="h-5 w-5" />
                          </button>
                        </div>

                        {/* Target User Info Card */}
                        <div className="p-3.5 rounded-xl bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] flex items-center justify-between">
                          <div>
                            <div className="font-bold text-xs text-[#171613] dark:text-white">{roleModalUser.name || 'User Profile'}</div>
                            <div className="text-[10px] text-[#8A867D] font-mono">{roleModalUser.email}</div>
                          </div>
                          <div className="text-right">
                            <span className="text-[9px] uppercase tracking-wider font-mono text-[#8A867D] block">Current Affiliation</span>
                            <span className="text-[11px] font-bold text-[#7C4DEF] dark:text-[#A78BFA] font-mono">
                              {roleModalUser.affiliation || 'B2C'}
                            </span>
                          </div>
                        </div>

                        {/* Role Selection Options */}
                        <div className="space-y-3">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95]">
                            Select Target Role
                          </label>

                          {/* 1. Platform Super Admin */}
                          <div 
                            onClick={() => setSelectedRoleType('super_admin')}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                              selectedRoleType === 'super_admin'
                                ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/20 shadow-xs'
                                : 'border-[#E5DACE] dark:border-[#333] hover:border-amber-400/50 bg-white dark:bg-[#242320]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <Shield className={`h-4 w-4 ${selectedRoleType === 'super_admin' ? 'text-amber-600 dark:text-amber-400' : 'text-[#8A867D]'}`} />
                                <span className="font-bold text-xs text-[#171613] dark:text-white">Platform Super Admin</span>
                              </div>
                              <input 
                                type="radio" 
                                name="roleType" 
                                checked={selectedRoleType === 'super_admin'}
                                onChange={() => setSelectedRoleType('super_admin')}
                                className="cursor-pointer text-[#7C4DEF] focus:ring-[#7C4DEF]" 
                              />
                            </div>
                            <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-1 pl-6">
                              Full platform-level administration across all institutes and accounts.
                            </p>

                            {/* Sub-selector for Super Admin: Full Access vs Read-Only */}
                            {selectedRoleType === 'super_admin' && (
                              <div className="mt-3 pt-3 border-t border-amber-200 dark:border-amber-900/50 pl-6 space-y-2 animate-fade-in">
                                <label className="text-[10px] font-bold text-amber-900 dark:text-amber-300 block uppercase tracking-wider">
                                  Permission Level
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setSelectedAccessLevel('full_access'); }}
                                    className={`py-1.5 px-2.5 rounded-lg text-[10px] font-bold cursor-pointer transition-all text-center border ${
                                      selectedAccessLevel === 'full_access'
                                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                        : 'bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-white border-[#E5DACE] dark:border-[#333]'
                                    }`}
                                  >
                                    Full Control (Edit/Delete)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setSelectedAccessLevel('read_only'); }}
                                    className={`py-1.5 px-2.5 rounded-lg text-[10px] font-bold cursor-pointer transition-all text-center border ${
                                      selectedAccessLevel === 'read_only'
                                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                        : 'bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-white border-[#E5DACE] dark:border-[#333]'
                                    }`}
                                  >
                                    Read-Only (Audit Mode)
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* 2. Institute Admin */}
                          <div 
                            onClick={() => setSelectedRoleType('institute_admin')}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                              selectedRoleType === 'institute_admin'
                                ? 'border-[#7C4DEF] bg-[#7C4DEF]/5 dark:bg-[#7C4DEF]/10 shadow-xs'
                                : 'border-[#E5DACE] dark:border-[#333] hover:border-[#7C4DEF]/50 bg-white dark:bg-[#242320]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <GraduationCap className={`h-4 w-4 ${selectedRoleType === 'institute_admin' ? 'text-[#7C4DEF]' : 'text-[#8A867D]'}`} />
                                <span className="font-bold text-xs text-[#171613] dark:text-white">Institute Admin</span>
                              </div>
                              <input 
                                type="radio" 
                                name="roleType" 
                                checked={selectedRoleType === 'institute_admin'}
                                onChange={() => setSelectedRoleType('institute_admin')}
                                className="cursor-pointer text-[#7C4DEF] focus:ring-[#7C4DEF]" 
                              />
                            </div>
                            <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-1 pl-6">
                              Grants Institute Director access. The Institute Admin directly manages teachers & students inside their own Institute Portal.
                            </p>

                            {/* Institute Selector */}
                            {selectedRoleType === 'institute_admin' && (
                              <div className="mt-3 pt-3 border-t border-[#7C4DEF]/20 pl-6 space-y-2 animate-fade-in">
                                <label className="text-[10px] font-bold text-[#7C4DEF] dark:text-[#C4B5FD] block uppercase tracking-wider">
                                  Assign To Institute
                                </label>
                                {institutesList.length === 0 ? (
                                  <p className="text-[11px] text-rose-500">
                                    No institutes found. Please create an institute in the Institutes tab first.
                                  </p>
                                ) : (
                                  <select
                                    value={selectedInstituteId}
                                    onChange={(e) => { e.stopPropagation(); setSelectedInstituteId(e.target.value); }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="w-full bg-white dark:bg-[#1E1E1E] border border-[#7C4DEF]/40 rounded-lg px-2.5 py-1.5 text-xs text-[#171613] dark:text-white font-medium outline-none focus:border-[#7C4DEF] cursor-pointer"
                                  >
                                    <option value="" disabled>Select an Institute...</option>
                                    {institutesList.map((inst: any) => (
                                      <option key={inst.id} value={inst.id}>
                                        {inst.name} ({inst.domain || inst.slug || 'Standard'})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            )}
                          </div>

                          {/* 3. Normal B2C Student */}
                          <div 
                            onClick={() => setSelectedRoleType('normal_user')}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                              selectedRoleType === 'normal_user'
                                ? 'border-[#7C4DEF] bg-[#7C4DEF]/5 dark:bg-[#7C4DEF]/10 shadow-xs'
                                : 'border-[#E5DACE] dark:border-[#333] hover:border-[#7C4DEF]/50 bg-white dark:bg-[#242320]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <UserIcon className={`h-4 w-4 ${selectedRoleType === 'normal_user' ? 'text-[#7C4DEF]' : 'text-[#8A867D]'}`} />
                                <span className="font-bold text-xs text-[#171613] dark:text-white">Student (Personal)</span>
                              </div>
                              <input 
                                type="radio" 
                                name="roleType" 
                                checked={selectedRoleType === 'normal_user'}
                                onChange={() => setSelectedRoleType('normal_user')}
                                className="cursor-pointer text-[#7C4DEF] focus:ring-[#7C4DEF]" 
                              />
                            </div>
                            <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-1 pl-6">
                              Individual student account. Personal learning mode.
                            </p>
                          </div>
                        </div>

                        {/* Audit Mode notification in modal */}
                        {isReadOnly && (
                          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-semibold animate-fade-in flex items-center gap-2">
                            <Shield className="h-4 w-4 text-amber-600 shrink-0" />
                            <span>Read-Only Audit Mode: You do not have permission to modify roles or permissions.</span>
                          </div>
                        )}

                        {/* Feedback message */}
                        {roleActionMessage && (
                          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold animate-fade-in">
                            {roleActionMessage}
                          </div>
                        )}

                        {/* Footer Buttons */}
                        <div className="flex items-center justify-end gap-3 pt-2">
                          <button
                            type="button"
                            disabled={savingRole}
                            onClick={() => setRoleModalUser(null)}
                            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white hover:bg-[#E5DACE] dark:hover:bg-[#333] cursor-pointer transition"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingRole || isReadOnly || (selectedRoleType === 'institute_admin' && !selectedInstituteId)}
                            onClick={handleSaveRoleAssignment}
                            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7C4DEF] hover:bg-[#6838df] text-white cursor-pointer transition shadow-xs flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {savingRole ? (
                              <>
                                <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                Saving Role...
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="h-4 w-4" />
                                Save Role & Permissions
                              </>
                            )}
                          </button>
                        </div>

                      </div>
                    </div>
                  )}
                </div>


              </div>
            )}

            {/* CONTENT TAB */}
            {adminTab === 'content' && (
              <div className="space-y-6 animate-fade-in text-xs text-left" id="admin-content-view">
                
                {/* Content type navigation tabs */}
                <div className="flex border-b border-[#E5DACE] dark:border-[#333]">
                  <button
                    onClick={() => { setContentTab('notes'); setContentSearch(''); }}
                    className={`px-4 py-2.5 text-xs font-semibold transition-all border-b-2 cursor-pointer flex items-center gap-2 ${contentTab === 'notes' ? 'border-[#7C4DEF] text-[#7C4DEF] font-bold' : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'}`}
                  >
                    <FileText className="h-4 w-4" />
                    <span>Study Notes ({contentLists.notes.length})</span>
                  </button>
                  <button
                    onClick={() => { setContentTab('quizzes'); setContentSearch(''); }}
                    className={`px-4 py-2.5 text-xs font-semibold transition-all border-b-2 cursor-pointer flex items-center gap-2 ${contentTab === 'quizzes' ? 'border-[#7C4DEF] text-[#7C4DEF] font-bold' : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'}`}
                  >
                    <HelpCircle className="h-4 w-4" />
                    <span>Practice Tests ({contentLists.quizzes.length})</span>
                  </button>
                  <button
                    onClick={() => { setContentTab('mindmaps'); setContentSearch(''); }}
                    className={`px-4 py-2.5 text-xs font-semibold transition-all border-b-2 cursor-pointer flex items-center gap-2 ${contentTab === 'mindmaps' ? 'border-[#7C4DEF] text-[#7C4DEF] font-bold' : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'}`}
                  >
                    <Network className="h-4 w-4" />
                    <span>Mind Maps ({contentLists.mindmaps.length})</span>
                  </button>
                  <button
                    onClick={() => { setContentTab('flashcards'); setContentSearch(''); }}
                    className={`px-4 py-2.5 text-xs font-semibold transition-all border-b-2 cursor-pointer flex items-center gap-2 ${contentTab === 'flashcards' ? 'border-[#7C4DEF] text-[#7C4DEF] font-bold' : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'}`}
                  >
                    <Layers className="h-4 w-4" />
                    <span>Flashcards ({contentLists.flashcards.length})</span>
                  </button>
                  <button
                    onClick={() => { setContentTab('publicShares'); setContentSearch(''); }}
                    className={`px-4 py-2.5 text-xs font-semibold transition-all border-b-2 cursor-pointer flex items-center gap-2 ${contentTab === 'publicShares' ? 'border-[#7C4DEF] text-[#7C4DEF] font-bold' : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'}`}
                  >
                    <Link2 className="h-4 w-4" />
                    <span>Shared Links ({contentLists.publicShares.length})</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                      <h3 className="text-base font-bold text-[#171613] dark:text-white capitalize">{contentTab} Library Indexes</h3>
                      <p className="text-[#625F58] dark:text-[#A19D95] text-xs mt-0.5">Audit files generated by SaaS users. Deletions are soft-deleted where possible.</p>
                    </div>

                    <div className="relative w-full sm:w-72 shrink-0">
                      <Search className="h-4 w-4 text-[#766C78] dark:text-[#A19D95] absolute left-3 top-2.5" />
                      <input 
                        type="text" 
                        value={contentSearch}
                        onChange={(e) => setContentSearch(e.target.value)}
                        placeholder={`Search ${contentTab} by title or user...`}
                        className="w-full bg-[#fcf8f5] dark:bg-[#252525] rounded-xl border border-[#E5DACE] dark:border-[#333] py-2 pl-9 pr-4 text-xs text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  </div>

                  {loadingContent ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95] flex flex-col items-center justify-center gap-2">
                      <div className="h-5 w-5 border-2 border-[#7C4DEF] border-t-transparent rounded-full animate-spin" />
                      Scanning database tables...
                    </div>
                  ) : filteredContent.length === 0 ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95]">
                      No matching records found in this category.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E]">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#F0EFEC] dark:bg-[#252525] border-b border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] font-mono text-[10px]">
                          <tr>
                            <th className="p-3">Resource ID</th>
                            <th className="p-3">Document Title</th>
                            <th className="p-3">Generated By (Email)</th>
                            <th className="p-3">Feature Type</th>
                            <th className="p-3">Created At</th>
                            <th className="p-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333]">
                          {filteredContent.map((item: any) => {
                            const isDeleted = item.isDeleted || false;
                            
                            return (
                              <tr key={item.id} className={`hover:bg-[#F0EFEC] dark:hover:bg-[#252525] transition-colors ${isDeleted ? 'bg-[#FBE8E6]/40 dark:bg-rose-950/20 opacity-50 line-through' : ''}`}>
                                <td className="p-3 font-mono text-[#625F58] dark:text-[#A19D95] text-[10px]">
                                  {item.id}
                                </td>
                                
                                <td className="p-3">
                                  <div className="font-bold text-[#171613] dark:text-white max-w-sm truncate">{item.title}</div>
                                  {item.shareSlug && (
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-[#E9DFFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#A78BFA] text-[9px] mt-1 font-mono border border-[#7C4DEF]/30">
                                      Slug: {item.shareSlug}
                                    </span>
                                  )}
                                </td>

                                <td className="p-3">
                                  <div className="text-[#171613] dark:text-white font-mono text-[11px]">{item.userEmail}</div>
                                </td>

                                <td className="p-3 font-mono">
                                  <span className="px-2 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] font-bold text-[#171613] dark:text-white">
                                    {item.featureType}
                                  </span>
                                </td>

                                <td className="p-3 font-mono text-[#625F58] dark:text-[#A19D95] text-[10px]">
                                  {item.createdAt ? new Date(item.createdAt).toLocaleString() : 'N/A'}
                                </td>

                                <td className="p-3 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {contentTab === 'notes' && !isDeleted && (
                                      <button
                                        onClick={() => openAuthenticatedNoteDownload(item.id, 'academic')}
                                        className="px-2.5 py-1 bg-[#F0EFEC] dark:bg-[#252525] hover:bg-[#E5DACE] dark:hover:bg-[#333] text-[#171613] dark:text-white font-bold border border-[#E5DACE] dark:border-[#333] rounded-lg text-[10px] cursor-pointer shadow-xs"
                                      >
                                        Inspect
                                      </button>
                                    )}

                                    {contentTab === 'publicShares' && (
                                      <button
                                        onClick={() => window.open(`/shared-note/${item.shareSlug}`, '_blank')}
                                        className="px-2.5 py-1 bg-[#E9DFFF] dark:bg-[#2A1E4A] hover:bg-[#7C4DEF] text-[#7C4DEF] dark:text-[#A78BFA] hover:text-white font-bold border border-[#7C4DEF]/30 rounded-lg text-[10px] cursor-pointer transition-colors shadow-xs"
                                      >
                                        Visit Shared Link
                                      </button>
                                    )}

                                    {!isDeleted && (
                                      <button
                                        disabled={isReadOnly}
                                        onClick={() => handleDeleteContent(item.id, item.featureType)}
                                        className={`p-1 transition-colors ${
                                          isReadOnly ? 'opacity-40 cursor-not-allowed text-[#8A867D]' : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#B42318] dark:hover:text-rose-400 cursor-pointer'
                                        }`}
                                        title={isReadOnly ? "Audit Mode: Deleting content is disabled" : "Delete generation permanent"}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* LEDGER TAB */}
            {adminTab === 'ledger' && (
              <div className="space-y-6 animate-fade-in text-xs text-left" id="admin-ledger-view">
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                      <h3 className="text-base font-bold text-[#171613] dark:text-white">Full Credit Activity & Audit logs</h3>
                      <p className="text-[#625F58] dark:text-[#A19D95] text-xs mt-0.5">Chronological list of all token and credit transactions on EliteLearnX.</p>
                    </div>

                    <div className="relative w-full md:w-72 shrink-0">
                      <Search className="h-4 w-4 text-[#766C78] dark:text-[#A19D95] absolute left-3 top-2.5" />
                      <input 
                        type="text" 
                        value={ledgerSearch}
                        onChange={(e) => setLedgerSearch(e.target.value)}
                        placeholder="Search by user or description..."
                        className="w-full bg-[#fcf8f5] dark:bg-[#252525] rounded-xl border border-[#E5DACE] dark:border-[#333] py-2 pl-9 pr-4 text-xs text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  </div>

                  {/* Multi-Filter Bar */}
                  <div className="grid gap-3 grid-cols-2 md:grid-cols-5 p-4 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#F0EFEC] dark:bg-[#252525] text-[11px] font-mono shadow-xs">
                    <div>
                      <label className="text-[9px] uppercase font-mono text-[#171613] dark:text-white font-bold block mb-1">Feature Type</label>
                      <select
                        value={ledgerFeatureFilter}
                        onChange={(e) => setLedgerFeatureFilter(e.target.value)}
                        className="w-full bg-[#FCF8F5] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] rounded px-2 py-1 text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                      >
                        <option value="all">All Features</option>
                        <option value="note">Notes Summary</option>
                        <option value="quiz">Quizzes</option>
                        <option value="mind map">Mind Maps</option>
                        <option value="flashcards">Flashcards</option>
                        <option value="admin adjustment">Admin adjustments</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[9px] uppercase font-mono text-[#171613] dark:text-white font-bold block mb-1">Flow Type</label>
                      <select
                        value={ledgerTypeFilter}
                        onChange={(e) => setLedgerTypeFilter(e.target.value)}
                        className="w-full bg-[#FCF8F5] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] rounded px-2 py-1 text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                      >
                        <option value="all">All Flows</option>
                        <option value="deduction">Deduction (-)</option>
                        <option value="grant">Grant (+)</option>
                        <option value="admin_adjustment">Admin Changes</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[9px] uppercase font-mono text-[#171613] dark:text-white font-bold block mb-1">Start Date</label>
                      <input 
                        type="date"
                        value={ledgerStartDate}
                        onChange={(e) => setLedgerStartDate(e.target.value)}
                        className="w-full bg-[#FCF8F5] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] rounded px-2 py-0.5 text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                      />
                    </div>

                    <div>
                      <label className="text-[9px] uppercase font-mono text-[#171613] dark:text-white font-bold block mb-1">End Date</label>
                      <input 
                        type="date"
                        value={ledgerEndDate}
                        onChange={(e) => setLedgerEndDate(e.target.value)}
                        className="w-full bg-[#FCF8F5] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] rounded px-2 py-0.5 text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                      />
                    </div>

                    <div className="flex items-end">
                      <button
                        onClick={() => {
                          setLedgerSearch('');
                          setLedgerFeatureFilter('all');
                          setLedgerTypeFilter('all');
                          setLedgerStartDate('');
                          setLedgerEndDate('');
                        }}
                        className="w-full py-1 text-[10px] uppercase tracking-wider font-bold text-[#171613] dark:text-white bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] rounded hover:bg-[#F7F2E9] dark:hover:bg-[#333] transition cursor-pointer shadow-xs"
                      >
                        Reset Filters
                      </button>
                    </div>
                  </div>

                  {loadingLedger ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95] flex flex-col items-center justify-center gap-2">
                      <div className="h-5 w-5 border-2 border-[#7C4DEF] border-t-transparent rounded-full animate-spin" />
                      Loading credit ledger from audit logs...
                    </div>
                  ) : filteredLedger.length === 0 ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95]">
                      No ledger records fit the specified filters.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E]">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#F0EFEC] dark:bg-[#252525] border-b border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] font-mono text-[10px]">
                          <tr>
                            <th className="p-3">Ledger ID</th>
                            <th className="p-3">User (Email)</th>
                            <th className="p-3">Feature Type</th>
                            <th className="p-3">Credits Flow</th>
                            <th className="p-3">Audit Details</th>
                            <th className="p-3">Timestamp</th>
                            <th className="p-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333]">
                          {filteredLedger.map((row) => {
                            const isNegative = row.amount < 0;
                            const isZero = row.amount === 0;
                            const isAdjustment = row.type === 'admin_adjustment';
                            
                            return (
                              <tr key={row.id} className="hover:bg-[#F0EFEC] dark:hover:bg-[#252525] transition-colors">
                                <td className="p-3 font-mono text-[#625F58] dark:text-[#A19D95] text-[10px]">
                                  {row.id}
                                </td>
                                
                                <td className="p-3 font-mono font-bold text-[#171613] dark:text-white">
                                  {row.userEmail}
                                </td>

                                <td className="p-3 font-mono">
                                  <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                    isAdjustment 
                                      ? 'bg-[#E9DFFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#A78BFA] border-[#7C4DEF]/30' 
                                      : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white border-[#E5DACE] dark:border-[#333]'
                                  }`}>
                                    {row.featureType}
                                  </span>
                                </td>

                                <td className="p-3 font-mono text-sm font-black">
                                  {isZero ? (
                                    <span className="text-[#625F58] dark:text-[#A19D95]">0</span>
                                  ) : isNegative ? (
                                    <span className="text-[#B42318] dark:text-rose-400">-{Math.abs(row.amount)}</span>
                                  ) : (
                                    <span className="text-emerald-700 dark:text-emerald-400">+{row.amount}</span>
                                  )}
                                </td>

                                <td className="p-3">
                                  <div className="text-[#171613] dark:text-white max-w-xs">{row.description}</div>
                                  {row.resourceTitle && (
                                    <div className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-sans italic mt-0.5 truncate" title={row.resourceTitle}>
                                      Resource: {row.resourceTitle}
                                    </div>
                                  )}
                                </td>

                                <td className="p-3 font-mono text-[#625F58] dark:text-[#A19D95] text-[10px]">
                                  {row.createdAt ? new Date(row.createdAt).toLocaleString() : 'N/A'}
                                </td>

                                <td className="p-3 text-right">
                                  {row.resourceId && row.featureType.toLowerCase() === 'note' && (
                                    <button
                                      onClick={() => openAuthenticatedNoteDownload(row.resourceId, 'academic')}
                                      className="px-2.5 py-1 bg-[#F0EFEC] dark:bg-[#252525] hover:bg-[#E5DACE] dark:hover:bg-[#333] text-[#171613] dark:text-white font-bold border border-[#E5DACE] dark:border-[#333] rounded-lg text-[10px] cursor-pointer shadow-xs"
                                    >
                                      Inspect Generated Note
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ADMIN AUDIT LOGS TAB */}
            {adminTab === 'audit' && (
              <div className="space-y-6 animate-fade-in text-xs text-left" id="admin-audit-view">
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                      <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-[#7C4DEF]" />
                        Admin & Sensitive Action Audit Trail
                      </h3>
                      <p className="text-[#625F58] dark:text-[#A19D95] text-xs mt-0.5">
                        Tamper-evident record of Super Admin, Platform B2B, and Institute Admin mutations (secrets automatically redacted).
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                      <div className="relative flex-1 md:w-64">
                        <Search className="h-4 w-4 text-[#766C78] dark:text-[#A19D95] absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') fetchAuditLogs(0);
                          }}
                          placeholder="Search actor, path, target, reqId..."
                          className="w-full bg-[#fcf8f5] dark:bg-[#252525] rounded-xl border border-[#E5DACE] dark:border-[#333] py-2 pl-9 pr-3 text-xs text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                        />
                      </div>

                      <select
                        value={auditMethodFilter}
                        onChange={(e) => setAuditMethodFilter(e.target.value)}
                        className="bg-[#fcf8f5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] rounded-xl px-3 py-2 text-xs text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                      >
                        <option value="all">All Methods</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="PATCH">PATCH</option>
                        <option value="DELETE">DELETE</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => fetchAuditLogs(0)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white font-semibold px-3.5 py-2 text-xs cursor-pointer transition-colors"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                        Filter
                      </button>
                    </div>
                  </div>

                  {auditMigrationPending && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
                      <span>
                        <strong>Note:</strong> Showing in-memory fallback logs (`{auditSource}`). Run migration <code className="font-mono px-1 py-0.5 rounded bg-amber-200/50 dark:bg-amber-900/50">20261207_admin_audit_logs.sql</code> in Supabase for permanent persistence across deployments.
                      </span>
                    </div>
                  )}

                  {auditLoading && auditLogs.length === 0 ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95] flex items-center justify-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-[#7C4DEF]" />
                      <span>Loading audit trail...</span>
                    </div>
                  ) : auditLogs.length === 0 ? (
                    <div className="py-12 text-center text-[#625F58] dark:text-[#A19D95]">
                      No audit events recorded for the selected filters yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333]">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F0EFEC] dark:bg-[#252525] text-[10px] font-mono uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] border-b border-[#E5DACE] dark:border-[#333]">
                            <th className="py-2.5 px-3">Timestamp</th>
                            <th className="py-2.5 px-3">Actor</th>
                            <th className="py-2.5 px-3">Method & Action</th>
                            <th className="py-2.5 px-3">Target</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Request ID</th>
                            <th className="py-2.5 px-3 text-right">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DACE] dark:divide-[#2E2D2A] text-[11px]">
                          {auditLogs.map((log: any) => {
                            const isExpanded = expandedAuditId === log.id;
                            const statusOk = Number(log.status_code) < 400;
                            return (
                              <React.Fragment key={log.id}>
                                <tr className="hover:bg-[#FCF8F5] dark:hover:bg-[#252525]/60 transition-colors">
                                  <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[10px] text-[#625F58] dark:text-[#A19D95]">
                                    {log.created_at ? new Date(log.created_at).toLocaleString() : '-'}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-semibold text-[#171613] dark:text-white truncate max-w-[180px]">
                                      {log.actor_email || log.actor_id}
                                    </div>
                                    <div className="text-[10px] font-mono text-[#766C78] dark:text-[#A19D95]">
                                      {log.actor_role}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-1.5">
                                      <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                        log.method === 'DELETE'
                                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                          : 'bg-[#E9DFFF] text-[#5B21B6] dark:bg-[#2A1E4A] dark:text-[#C4B5FD]'
                                      }`}>
                                        {log.method}
                                      </span>
                                      <span className="font-medium text-[#171613] dark:text-white truncate max-w-[220px]" title={log.path}>
                                        {log.action}
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-[#766C78] dark:text-[#A19D95] truncate max-w-[260px]">
                                      {log.path}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-[10px] text-[#625F58] dark:text-[#A19D95]">
                                    <div>{log.target_type || '-'}</div>
                                    {log.target_id && (
                                      <div className="truncate max-w-[130px] text-[#171613] dark:text-zinc-300" title={log.target_id}>
                                        {log.target_id}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                                      statusOk
                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                    }`}>
                                      {log.status_code}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-[10px] text-[#625F58] dark:text-[#A19D95]">
                                    {log.request_id || '-'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setExpandedAuditId(isExpanded ? null : log.id)}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7C4DEF] hover:underline cursor-pointer"
                                    >
                                      {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                      {isExpanded ? 'Hide' : 'Metadata'}
                                    </button>
                                  </td>
                                </tr>
                                {isExpanded && (
                                  <tr className="bg-[#FCF8F5] dark:bg-[#161614]">
                                    <td colSpan={7} className="p-3">
                                      <div className="flex flex-wrap gap-4 text-[10px] font-mono text-[#625F58] dark:text-[#A19D95] mb-2">
                                        <span>IP: {log.ip_address || '-'}</span>
                                        {log.institute_id && <span>Institute ID: {log.institute_id}</span>}
                                        <span>Actor ID: {log.actor_id}</span>
                                      </div>
                                      <pre className="rounded-lg bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#333] p-3 text-[10px] font-mono text-[#171613] dark:text-zinc-200 overflow-x-auto max-h-56">
                                        {JSON.stringify(log.metadata || {}, null, 2)}
                                      </pre>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {auditTotal > 0 && (
                    <div className="flex items-center justify-between pt-2 text-[11px] text-[#625F58] dark:text-[#A19D95]">
                      <span>
                        Showing {Math.min(auditOffset + 1, auditTotal)}–{Math.min(auditOffset + auditLogs.length, auditTotal)} of {auditTotal}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={auditOffset <= 0 || auditLoading}
                          onClick={() => fetchAuditLogs(Math.max(0, auditOffset - 50))}
                          className="px-3 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#252525] font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Prev
                        </button>
                        <button
                          type="button"
                          disabled={auditOffset + auditLogs.length >= auditTotal || auditLoading}
                          onClick={() => fetchAuditLogs(auditOffset + 50)}
                          className="px-3 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#252525] font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* COUPONS TAB */}
            {adminTab === 'coupons' && (
              <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 text-xs text-left space-y-6 animate-fade-in shadow-xs">
                <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-1.5 border-b border-[#E5DACE] dark:border-[#333] pb-3">
                  <Tag className="h-5 w-5 text-[#7C4DEF]" />
                  SaaS Coupons and Discounts configuration
                </h3>

                <form onSubmit={handleCreateCoupon} className="grid gap-4 sm:grid-cols-5 items-end bg-[#F0EFEC] dark:bg-[#252525] p-4 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                  <div>
                    <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Coupon code</label>
                    <input 
                      type="text"
                      placeholder="e.g. SUMMERSALE"
                      value={newCoupon.code}
                      onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                      className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Discount Type</label>
                    <select
                      value={newCoupon.discountType}
                      onChange={(e) => setNewCoupon({ ...newCoupon, discountType: e.target.value as 'percentage' | 'fixed' })}
                      className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed Cash ($)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Value</label>
                    <input 
                      type="number"
                      value={newCoupon.discountValue}
                      onChange={(e) => setNewCoupon({ ...newCoupon, discountValue: Number(e.target.value) })}
                      className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      min={1}
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Usage Limit</label>
                    <input 
                      type="number"
                      value={newCoupon.usageLimit}
                      onChange={(e) => setNewCoupon({ ...newCoupon, usageLimit: Number(e.target.value) })}
                      className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      min={1}
                      required
                    />
                  </div>

                  <button 
                    type="submit"
                    disabled={isReadOnly}
                    className={`rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs transition ${
                      isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                    }`}
                  >
                    Save Coupon
                  </button>
                </form>

                <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] border-b border-[#E5DACE] dark:border-[#333]">
                      <tr>
                        <th className="p-3">Coupon Code</th>
                        <th className="p-3">Discount Value</th>
                        <th className="p-3">Usage Limits</th>
                        <th className="p-3">Current Use Count</th>
                        <th className="p-3">Expiry Date</th>
                        <th className="p-3 text-right">Delete</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333] font-mono">
                      {coupons.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-[#625F58] dark:text-[#A19D95] font-sans">
                            No coupon codes configured.
                          </td>
                        </tr>
                      ) : (
                        coupons.map((c) => (
                          <tr key={c.code} className="hover:bg-[#F0EFEC] dark:hover:bg-[#252525] dark:bg-[#252525] transition-colors">
                            <td className="p-3 font-bold text-[#171613] dark:text-white">{c.code}</td>
                            <td className="p-3 text-[#7C4DEF] font-bold">
                              {c.discountType === 'percentage' ? `${c.discountValue}% Off` : `$${c.discountValue} Off`}
                            </td>
                            <td className="p-3 text-[#171613] dark:text-white">{c.usageLimit} Max</td>
                            <td className="p-3 text-[#625F58] dark:text-[#A19D95] font-bold">{c.usageCount || 0} claimed</td>
                            <td className="p-3 text-[#625F58] dark:text-[#A19D95]">{c.expiryDate}</td>
                            <td className="p-3 text-right">
                              <button 
                                disabled={isReadOnly}
                                onClick={() => handleDeleteCoupon(c.code)}
                                className={`p-1 transition ${
                                  isReadOnly ? 'opacity-40 cursor-not-allowed text-[#8A867D]' : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#B42318] cursor-pointer'
                                }`}
                                title={isReadOnly ? "Audit Mode: Deleting coupons is disabled" : "Delete coupon"}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* PLANS TAB */}
            {adminTab === 'plans' && (
              <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 text-xs text-left space-y-6 animate-fade-in shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5DACE] dark:border-[#333] pb-4">
                  <div>
                    <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-2">
                      <Award className="h-5 w-5 text-[#7C4DEF]" />
                      SaaS Plans, Limits & Costs Configuration
                    </h3>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                      Admin Edit Panel — Edit subscription pricing, credit limits, and features per tier below.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#7C4DEF] bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 px-3 py-1.5 rounded-lg border border-[#7C4DEF]/30 font-semibold self-start sm:self-auto">
                    <Edit3 className="h-3 w-3" />
                    Editable Fields (USD / Credits)
                  </span>
                </div>

                <div className="grid gap-6 grid-cols-1 md:grid-cols-2 xl:grid-cols-2">
                  {plans.map((p, i) => (
                    <div key={p.id || p.name} className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-5 space-y-5 shadow-xs relative hover:border-[#7C4DEF]/40 transition-all">
                      
                      {/* Card Header & Tier Badge */}
                      <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#333] pb-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] font-mono text-[10px] font-bold border border-[#7C4DEF]/30 uppercase">
                            Tier #{i + 1} ({p.id || `plan-${i}`})
                          </span>
                          {(p.id === 'free' || p.name.toLowerCase().includes('free')) && (
                            <span className="text-[9px] bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white px-2 py-0.5 rounded-full border border-[#E5DACE] dark:border-[#333] font-bold">
                              Free Tier
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-emerald-800 font-mono flex items-center gap-1 bg-[#DCEDE2] border border-emerald-300 px-2 py-0.5 rounded-full font-bold">
                          <Check className="h-3 w-3" /> Editable
                        </span>
                      </div>

                      {/* Plan Title Input */}
                      <div>
                        <label className="text-[10px] font-mono uppercase text-[#171613] dark:text-white font-bold block mb-1">
                          Plan Display Name
                        </label>
                        <input
                          type="text"
                          value={p.name}
                          onChange={(e) => {
                            const updated = [...plans];
                            updated[i].name = e.target.value;
                            setPlans(updated);
                          }}
                          className="w-full text-sm font-bold text-[#171613] dark:text-white bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] focus:border-[#7C4DEF] rounded-lg px-3 py-2 focus:outline-none transition-all placeholder-[#766C78] dark:placeholder-[#666]"
                          placeholder="Plan Display Title (e.g. Monthly Pro)"
                        />
                      </div>

                      {/* Limits & Price Inputs Grid */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] p-3 rounded-xl space-y-1">
                          <label className="text-[9px] text-[#171613] dark:text-white uppercase font-mono font-bold block">
                            Price ($ USD)
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-[#766C78] font-mono text-xs font-bold">$</span>
                            <input
                              type="number"
                              value={p.price}
                              onChange={(e) => {
                                const updated = [...plans];
                                updated[i].price = Number(e.target.value);
                                setPlans(updated);
                              }}
                              className="w-full text-sm font-bold text-[#171613] dark:text-white bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] focus:border-[#7C4DEF] rounded-md pl-6 pr-2 py-1.5 focus:outline-none font-mono placeholder-[#766C78] dark:placeholder-[#666]"
                            />
                          </div>
                        </div>

                        <div className="bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] p-3 rounded-xl space-y-1">
                          <label className="text-[9px] text-[#171613] dark:text-white uppercase font-mono font-bold block">
                            Note Limit (Credits)
                          </label>
                          <input
                            type="number"
                            value={p.noteLimit}
                            onChange={(e) => {
                              const updated = [...plans];
                              updated[i].noteLimit = Number(e.target.value);
                              setPlans(updated);
                            }}
                            className="w-full text-sm font-bold text-[#171613] dark:text-white bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] focus:border-[#7C4DEF] rounded-md px-2.5 py-1.5 focus:outline-none font-mono placeholder-[#766C78] dark:placeholder-[#666]"
                          />
                        </div>

                        <div className="bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] p-3 rounded-xl space-y-1">
                          <label className="text-[9px] text-[#171613] dark:text-white uppercase font-mono font-bold block">
                            Handwritten PDF Limit
                          </label>
                          <input
                            type="number"
                            value={p.handwrittenLimit}
                            onChange={(e) => {
                              const updated = [...plans];
                              updated[i].handwrittenLimit = Number(e.target.value);
                              setPlans(updated);
                            }}
                            className="w-full text-sm font-bold text-[#171613] dark:text-white bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] focus:border-[#7C4DEF] rounded-md px-2.5 py-1.5 focus:outline-none font-mono placeholder-[#766C78] dark:placeholder-[#666]"
                          />
                        </div>

                        <div className="bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] p-3 rounded-xl space-y-1">
                          <label className="text-[9px] text-[#171613] dark:text-white uppercase font-mono font-bold block">
                            Max PDF Exports Limit
                          </label>
                          <input
                            type="number"
                            value={p.pdfLimit}
                            onChange={(e) => {
                              const updated = [...plans];
                              updated[i].pdfLimit = Number(e.target.value);
                              setPlans(updated);
                            }}
                            className="w-full text-sm font-bold text-[#171613] dark:text-white bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] focus:border-[#7C4DEF] rounded-md px-2.5 py-1.5 focus:outline-none font-mono placeholder-[#766C78] dark:placeholder-[#666]"
                          />
                        </div>
                      </div>

                      {/* Features Area */}
                      <div className="space-y-2 pt-1 border-t border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono uppercase text-[#171613] dark:text-white font-bold block">
                          Plan Features (Comma Separated)
                        </label>
                        <textarea
                          value={p.features ? p.features.join(", ") : ""}
                          onChange={(e) => {
                            const updated = [...plans];
                            updated[i].features = e.target.value.split(",").map(f => f.trim()).filter(Boolean);
                            setPlans(updated);
                          }}
                          rows={3}
                          className="w-full text-xs text-[#171613] dark:text-white bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] focus:border-[#7C4DEF] rounded-lg p-3 focus:outline-none leading-relaxed transition-all font-sans placeholder-[#766C78] dark:placeholder-[#666]"
                          placeholder="50 Notes / Month, Premium Note Export, AI Teacher Access"
                        />
                        {/* Live Feature Badges Preview */}
                        {p.features && p.features.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {p.features.map((feat, fIdx) => (
                              <span key={fIdx} className="bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] border border-[#7C4DEF]/30 text-[9px] px-2 py-0.5 rounded-md font-sans font-medium">
                                ✓ {feat}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                    </div>
                  ))}
                </div>

                <div className="pt-4 flex items-center justify-between border-t border-[#E5DACE] dark:border-[#333]">
                  <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] font-sans">
                    Changes made above will take effect across the pricing table and payment gateway immediately upon saving.
                  </p>
                  <button
                    disabled={isReadOnly}
                    onClick={async () => {
                      if (isReadOnly) {
                        alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Plan modifications are disabled.");
                        return;
                      }
                      try {
                        const response = await fetch('/api/admin/plans/update', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${localStorage.getItem('token')}`
                          },
                          body: JSON.stringify({ plans }),
                        });
                        const resData = await response.json();
                        if (response.ok) {
                          alert('✓ Success! All SaaS Subscription tiers, costs, limits, and texts updated in server database.');
                        } else {
                          alert(`Error updating plans: ${resData.error || 'Unknown'}`);
                        }
                      } catch (err) {
                        console.error(err);
                        alert('Failed to save plans settings.');
                      }
                    }}
                    className={`rounded-xl px-6 py-3 font-bold text-white shadow-xs transition-all flex items-center gap-2 text-xs ${
                      isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                    }`}
                  >
                    <Save className="h-4 w-4" />
                    Save All SaaS Plans
                  </button>
                </div>
              </div>
            )}



            {/* CONFIG TAB */}
            {adminTab === 'config' && (
              <div className="space-y-6 animate-fade-in text-xs text-left" id="admin-configs">
                
                {/* Dynamic Credit Deduction Costs Configurator */}
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 space-y-6 shadow-xs">
                  <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#333] pb-3">
                    <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-2">
                      <CreditCard className="h-5 w-5 text-[#7C4DEF]" />
                      Dynamic Credit Deduction & Duration Rules Configurator
                    </h3>
                    <span className="text-[10px] font-mono bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] px-2.5 py-1 rounded-full border border-[#7C4DEF]/30 font-bold">
                      Live Admin & Supabase Sync
                    </span>
                  </div>

                  {/* Section 1: Core Features Base Costs */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-[#7C4DEF] uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <Zap className="h-4 w-4 text-[#7C4DEF]" />
                      Core Features Base Costs
                    </h4>
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">AI Notes Base Cost</label>
                        <input
                          type="number"
                          value={systemRules.noteGenerationCost}
                          onChange={(e) => setSystemRules({ ...systemRules, noteGenerationCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">Quiz Base Cost</label>
                        <input
                          type="number"
                          value={systemRules.quizGenerationCost}
                          onChange={(e) => setSystemRules({ ...systemRules, quizGenerationCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">Mind Map Cost</label>
                        <input
                          type="number"
                          value={systemRules.mindMapCost}
                          onChange={(e) => setSystemRules({ ...systemRules, mindMapCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">Flashcard Base Cost</label>
                        <input
                          type="number"
                          value={systemRules.flashcardCost}
                          onChange={(e) => setSystemRules({ ...systemRules, flashcardCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">Summary Audit Cost</label>
                        <input
                          type="number"
                          value={systemRules.summaryAuditCost}
                          onChange={(e) => setSystemRules({ ...systemRules, summaryAuditCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">Handwritten Note Cost</label>
                        <input
                          type="number"
                          value={systemRules.handwrittenNoteCost}
                          onChange={(e) => setSystemRules({ ...systemRules, handwrittenNoteCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">PDF Export Cost</label>
                        <input
                          type="number"
                          value={systemRules.pdfExportCost}
                          onChange={(e) => setSystemRules({ ...systemRules, pdfExportCost: Number(e.target.value) })}
                          className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 2: YouTube Duration Tiers */}
                  <div className="space-y-3 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                    <h4 className="text-xs font-bold text-[#7C4DEF] uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <Video className="h-4 w-4 text-rose-500" />
                      YouTube Video Duration Credits
                    </h4>
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">0 – 30 Minutes</label>
                        <input
                          type="number"
                          value={systemRules.ytCredits30}
                          onChange={(e) => setSystemRules({ ...systemRules, ytCredits30: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for ≤30m video</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">30 – 60 Mins (1 Hour)</label>
                        <input
                          type="number"
                          value={systemRules.ytCredits60}
                          onChange={(e) => setSystemRules({ ...systemRules, ytCredits60: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for 30–60m video</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">60 – 90 Mins (1.5 Hours)</label>
                        <input
                          type="number"
                          value={systemRules.ytCredits90}
                          onChange={(e) => setSystemRules({ ...systemRules, ytCredits90: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for 60–90m video</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">&gt; 90 Minutes (2+ Hours)</label>
                        <input
                          type="number"
                          value={systemRules.ytCredits120}
                          onChange={(e) => setSystemRules({ ...systemRules, ytCredits120: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for &gt;90m video</span>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Audio File Upload Duration Tiers */}
                  <div className="space-y-3 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                    <h4 className="text-xs font-bold text-[#7C4DEF] uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <Music className="h-4 w-4 text-indigo-500" />
                      Audio Upload Duration Credits
                    </h4>
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">0 – 30 Minutes</label>
                        <input
                          type="number"
                          value={systemRules.audioCredits30}
                          onChange={(e) => setSystemRules({ ...systemRules, audioCredits30: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for ≤30m audio</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">30 – 60 Mins (1 Hour)</label>
                        <input
                          type="number"
                          value={systemRules.audioCredits60}
                          onChange={(e) => setSystemRules({ ...systemRules, audioCredits60: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for 30–60m audio</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">60 – 90 Mins (1.5 Hours)</label>
                        <input
                          type="number"
                          value={systemRules.audioCredits90}
                          onChange={(e) => setSystemRules({ ...systemRules, audioCredits90: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for 60–90m audio</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">&gt; 90 Minutes (2+ Hours)</label>
                        <input
                          type="number"
                          value={systemRules.audioCredits120}
                          onChange={(e) => setSystemRules({ ...systemRules, audioCredits120: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for &gt;90m audio</span>
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Voice Recording Duration Tiers */}
                  <div className="space-y-3 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                    <h4 className="text-xs font-bold text-[#7C4DEF] uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <Mic className="h-4 w-4 text-amber-500" />
                      Voice Recording Duration Credits
                    </h4>
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">0 – 30 Minutes</label>
                        <input
                          type="number"
                          value={systemRules.recCredits30}
                          onChange={(e) => setSystemRules({ ...systemRules, recCredits30: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for ≤30m recording</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">30 – 60 Mins (1 Hour)</label>
                        <input
                          type="number"
                          value={systemRules.recCredits60}
                          onChange={(e) => setSystemRules({ ...systemRules, recCredits60: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for 30–60m recording</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">60 – 90 Mins (1.5 Hours)</label>
                        <input
                          type="number"
                          value={systemRules.recCredits90}
                          onChange={(e) => setSystemRules({ ...systemRules, recCredits90: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for 60–90m recording</span>
                      </div>

                      <div className="bg-[#F0EFEC] dark:bg-[#252525] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white uppercase block mb-1 font-bold">&gt; 90 Minutes (2+ Hours)</label>
                        <input
                          type="number"
                          value={systemRules.recCredits120}
                          onChange={(e) => setSystemRules({ ...systemRules, recCredits120: Number(e.target.value) })}
                          className="w-full rounded-lg bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white font-mono font-bold focus:border-[#7C4DEF] transition-colors outline-none placeholder-[#766C78] dark:placeholder-[#666]"
                        />
                        <span className="text-[9px] text-[#625F58] dark:text-[#A19D95] mt-1 block">Credits deducted for &gt;90m recording</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-[#E5DACE] dark:border-[#333]">
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] font-sans">
                      All duration-based credit deduction rules are synced live with Supabase.
                    </p>
                    <button
                      disabled={isReadOnly}
                      onClick={handleSaveRules}
                      className={`text-white font-bold px-6 py-2.5 rounded-xl transition-all shadow-xs text-xs flex items-center gap-2 ${
                        isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                      }`}
                    >
                      <Save className="h-4 w-4" />
                      Save All Dynamic Credit Rules in Supabase
                    </button>
                  </div>
                </div>
                
                {/* SMTP Config */}
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-1.5 border-b border-[#E5DACE] dark:border-[#333] pb-3">
                    <Mail className="h-5 w-5 text-[#7C4DEF]" />
                    SaaS SMTP Email Settings Configurator
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">SMTP Host Server</label>
                      <input 
                        type="text" 
                        value={smtp.host}
                        onChange={(e) => setSmtp({ ...smtp, host: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">SMTP Port</label>
                      <input 
                        type="number" 
                        value={smtp.port}
                        onChange={(e) => setSmtp({ ...smtp, port: Number(e.target.value) })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">SMTP Account Username</label>
                      <input 
                        type="text" 
                        value={smtp.username}
                        onChange={(e) => setSmtp({ ...smtp, username: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Sender Masking Name</label>
                      <input 
                        type="text" 
                        value={smtp.senderName}
                        onChange={(e) => setSmtp({ ...smtp, senderName: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Sender Email Mask</label>
                      <input 
                        type="text" 
                        value={smtp.senderEmail}
                        onChange={(e) => setSmtp({ ...smtp, senderEmail: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  </div>

                  <button 
                    disabled={isReadOnly}
                    onClick={() => handleSaveConfigs('smtp')}
                    className={`rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-xs transition ${
                      isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                    }`}
                  >
                    Save SMTP settings
                  </button>
                </div>

                {/* PhonePe Payment Gateway Config */}
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-1.5 border-b border-[#E5DACE] dark:border-[#333] pb-3">
                    <CreditCard className="h-5 w-5 text-[#7C4DEF]" />
                    PhonePe Payment Gateway Settings
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-4">
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">PhonePe Merchant ID</label>
                      <input 
                        type="text" 
                        value={api.phonepeMerchantId || ''}
                        onChange={(e) => setApi({ ...api, phonepeMerchantId: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                        placeholder="e.g. MERCHANT_UAT"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Salt Key</label>
                      <input 
                        type="password" 
                        value={api.phonepeSaltKey || ''}
                        onChange={(e) => setApi({ ...api, phonepeSaltKey: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                        placeholder="e.g. 099a0024-..."
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Salt Index</label>
                      <input 
                        type="text" 
                        value={api.phonepeSaltIndex || '1'}
                        onChange={(e) => setApi({ ...api, phonepeSaltIndex: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white placeholder-[#766C78] dark:placeholder-[#666] outline-none focus:border-[#7C4DEF]"
                        placeholder="e.g. 1"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Environment</label>
                      <select 
                        value={api.phonepeEnv || 'sandbox'}
                        onChange={(e) => setApi({ ...api, phonepeEnv: e.target.value })}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white outline-none cursor-pointer focus:border-[#7C4DEF]"
                      >
                        <option value="sandbox">Sandbox (UAT Test)</option>
                        <option value="production">Production (Live)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between bg-[#F0EFEC] dark:bg-[#252525] p-4 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                    <div>
                      <h4 className="font-bold text-[#171613] dark:text-white text-xs uppercase tracking-wide">Gateway Activation</h4>
                      <p className="text-[#625F58] dark:text-[#A19D95] text-[11px] mt-0.5">Toggle to require PhonePe payments for pricing subscription upgrades.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setApi({ ...api, phonepeActive: !api.phonepeActive })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${api.phonepeActive ? 'bg-[#7C4DEF] text-white shadow-xs' : 'bg-[#FFFFFF] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] border border-[#E5DACE] dark:border-[#333]'}`}
                    >
                      {api.phonepeActive ? 'GATEWAY ACTIVE' : 'INACTIVE (MOCK ONLY)'}
                    </button>
                  </div>

                  <button 
                    disabled={isReadOnly}
                    onClick={() => handleSaveConfigs('api')}
                    className={`rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-xs transition ${
                      isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                    }`}
                  >
                    Save PhonePe gateway settings
                  </button>
                </div>

                {/* Gemini Pool */}
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-1.5 border-b border-[#E5DACE] dark:border-[#333] pb-3">
                    <Database className="h-5 w-5 text-[#7C4DEF]" />
                    Gemini API Fail-safe Load Balancing Key Pool
                  </h3>

                  <div className="bg-[#F0EFEC] dark:bg-[#252525] p-4 rounded-xl border border-[#E5DACE] dark:border-[#333] flex justify-between items-center gap-4">
                    <div>
                      <h4 className="font-bold text-[#171613] dark:text-white text-xs uppercase tracking-wide">Emergency Backups Mode</h4>
                      <p className="text-[#625F58] dark:text-[#A19D95] text-[11px] mt-0.5">Toggle fallback to balance traffic dynamically with custom keys when primary usage triggers rate limits.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[#625F58] dark:text-[#A19D95] font-mono text-[10px]">Fail-safe Active:</span>
                      <button
                        disabled={isReadOnly}
                        onClick={() => {
                          if (isReadOnly) {
                            alert("Permission Denied: Your Super Admin account has Read-Only (Audit) access. Configuration modifications are disabled.");
                            return;
                          }
                          const updated = { ...api, useCustomKey: !api.useCustomKey };
                          setApi(updated);
                          // Save immediately
                          fetch('/api/admin/settings/save', {
                            method: 'POST',
                            headers: { 
                              'Content-Type': 'application/json',
                              'Authorization': `Bearer ${localStorage.getItem('token')}`
                            },
                            body: JSON.stringify({ section: 'api', payload: { api: updated } }),
                          });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition ${
                          isReadOnly ? 'opacity-50 cursor-not-allowed bg-zinc-300 dark:bg-zinc-800 text-zinc-600' :
                          api.useCustomKey ? 'bg-[#7C4DEF] text-white shadow-xs cursor-pointer' : 'bg-[#FFFFFF] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] border border-[#E5DACE] dark:border-[#333] cursor-pointer'
                        }`}
                      >
                        {api.useCustomKey ? 'ENABLED' : 'DISABLED'}
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-4 items-end bg-[#F0EFEC] dark:bg-[#252525] p-4 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Key Value (Credential String)</label>
                      <input 
                        type="text"
                        placeholder="AIzaSy..."
                        value={newKeyValue}
                        onChange={(e) => setNewKeyValue(e.target.value)}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white outline-none font-mono placeholder-[#766C78] dark:placeholder-[#666] focus:border-[#7C4DEF]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Label / Node Name</label>
                      <input 
                        type="text"
                        placeholder="e.g. Backup Key Alpha"
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        className="w-full rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2 text-[#171613] dark:text-white outline-none placeholder-[#766C78] dark:placeholder-[#666] focus:border-[#7C4DEF]"
                      />
                    </div>
                    <button
                      disabled={isReadOnly}
                      onClick={() => handleGeminiKeyAction('add', '')}
                      className={`w-full px-4 py-2.5 text-xs font-bold text-white rounded-xl transition shadow-xs ${
                        isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                      }`}
                    >
                      Add Custom Node
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] border-b border-[#E5DACE] dark:border-[#333]">
                        <tr>
                          <th className="p-3">Reference Label</th>
                          <th className="p-3">Secret Key (Obfuscated)</th>
                          <th className="p-3">Key Status</th>
                          <th className="p-3">Balancing Priority</th>
                          <th className="p-3 text-right">Primary Role</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333] font-mono">
                        {geminiKeys.map((k) => (
                          <tr key={k.id} className="hover:bg-[#F0EFEC] dark:hover:bg-[#252525] dark:bg-[#252525] transition-colors">
                            <td className="p-3 font-bold text-[#171613] dark:text-white">{k.name}</td>
                            <td className="p-3 text-[#625F58] dark:text-[#A19D95] font-mono">{k.obfuscated}</td>
                            <td className="p-3">
                              <button
                                disabled={isReadOnly}
                                onClick={() => handleGeminiKeyAction('toggle', k.id)}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition ${
                                  isReadOnly ? 'opacity-50 cursor-not-allowed bg-zinc-200 text-zinc-600 border border-zinc-300' :
                                  k.enabled ? 'bg-[#DCEDE2] text-emerald-800 border border-emerald-300 cursor-pointer' : 'bg-[#FBE8E6] text-[#B42318] border border-red-200 cursor-pointer'
                                }`}
                              >
                                {k.enabled ? 'Enabled' : 'Offline'}
                              </button>
                            </td>
                            <td className="p-3">
                              {k.role === 'primary' ? (
                                <span className="text-[#625F58] dark:text-[#A19D95]">N/A</span>
                              ) : (
                                <select
                                  value={k.priority || 1}
                                  disabled={isReadOnly}
                                  onChange={(e) => handleGeminiKeyAction('update-priority', k.id, { priority: Number(e.target.value) })}
                                  className="bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] rounded px-1.5 py-1 text-[10px] font-mono text-[#171613] dark:text-white cursor-pointer outline-none focus:border-[#7C4DEF] disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {[1, 2, 3, 4, 5, 6, 7].map(num => (
                                    <option key={num} value={num}>Priority {num}</option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td className="p-3 text-right">
                              {k.role === 'primary' ? (
                                <span className="text-emerald-800 text-[10px] uppercase font-bold bg-[#DCEDE2] border border-emerald-300 px-2 py-0.5 rounded">Active Primary Node</span>
                              ) : k.enabled && (
                                <button
                                  disabled={isReadOnly}
                                  onClick={() => handleGeminiKeyAction('set-primary', k.id)}
                                  className={`rounded px-2.5 py-1 text-[10px] font-sans shadow-xs transition-colors ${
                                    isReadOnly ? 'bg-zinc-200 text-zinc-500 cursor-not-allowed border border-zinc-300' : 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 hover:bg-[#7C4DEF] hover:text-white border border-[#7C4DEF]/30 text-[#7C4DEF] cursor-pointer'
                                  }`}
                                >
                                  Make Primary
                                </button>
                              )}

                              {k.id !== 'primary' && k.id !== 'backup-1' && k.id !== 'backup-2' && (
                                <button 
                                  disabled={isReadOnly}
                                  onClick={() => handleGeminiKeyAction('delete', k.id)}
                                  className={`p-1 inline-block ml-3 transition ${
                                    isReadOnly ? 'opacity-40 cursor-not-allowed text-[#8A867D]' : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#B42318] cursor-pointer'
                                  }`}
                                  title={isReadOnly ? "Audit Mode: Key deletion disabled" : "Delete custom key"}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* B2B Institute Batch Rules & Activation Thresholds */}
                <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#333] pb-3">
                    <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-[#7C4DEF]" />
                      Batch Rules &amp; Limits
                    </h3>
                    <span className="text-[10px] font-mono bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] px-2.5 py-1 rounded-full border border-[#7C4DEF]/30 font-bold">
                      Dynamic Super Admin Rule
                    </span>
                  </div>

                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
                    To start or activate any institute batch, it must have at least the minimum required number of enrolled students. 
                    Batches with fewer students remain in <strong className="text-[#171613] dark:text-white font-semibold">Forming</strong> status so students can join. 
                    Once the enrolled count reaches or exceeds the threshold, the batch automatically promotes to <strong className="text-emerald-700 font-semibold">Active</strong> status.
                  </p>

                  <div className="grid gap-4 sm:grid-cols-3 bg-[#F0EFEC] dark:bg-[#252525] p-4 rounded-xl border border-[#E5DACE] dark:border-[#333]">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block">
                        Global Default Students to Start Batch
                      </label>
                      <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                        Default student count required for a batch to activate across all institutes (default is 20).
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <input 
                        type="number"
                        min="1"
                        max="1000"
                        value={globalBatchMinStudents}
                        onChange={(e) => setGlobalBatchMinStudents(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-28 rounded-xl bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] p-2.5 text-[#171613] dark:text-white font-mono font-bold text-center text-sm outline-none focus:border-[#7C4DEF]"
                      />
                      <button 
                        onClick={handleSaveGlobalBatchThreshold}
                        disabled={savingBatchSettings || isReadOnly}
                        className={`rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs transition flex items-center gap-1.5 whitespace-nowrap ${
                          isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer disabled:opacity-60'
                        }`}
                      >
                        <Save className="h-4 w-4" />
                        {savingBatchSettings ? 'Saving...' : 'Save Default'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-3.5 space-y-2">
                    <h5 className="text-[11px] font-bold uppercase font-mono text-[#7C4DEF]">Dynamic Threshold Hierarchy (Super Admin Exclusive Control)</h5>
                    <div className="grid gap-2 sm:grid-cols-3 text-[11px] text-[#625F58] dark:text-[#A19D95]">
                      <div className="bg-white dark:bg-[#1E1E1E] p-2.5 rounded-lg border border-[#E5DACE] dark:border-[#333]">
                        <span className="font-bold text-[#171613] dark:text-white block">1. Batch Custom Override</span>
                        Set below by Super Admin for a specific individual batch.
                      </div>
                      <div className="bg-white dark:bg-[#1E1E1E] p-2.5 rounded-lg border border-[#E5DACE] dark:border-[#333]">
                        <span className="font-bold text-[#171613] dark:text-white block">2. Institute Custom Override</span>
                        Set below by Super Admin for a specific individual institute.
                      </div>
                      <div className="bg-white dark:bg-[#1E1E1E] p-2.5 rounded-lg border border-[#E5DACE] dark:border-[#333]">
                        <span className="font-bold text-[#171613] dark:text-white block">3. Global System Default</span>
                        Fallback rule (currently <strong className="text-[#171613] dark:text-white">{globalBatchMinStudents} students</strong>) applied whenever no custom override is set.
                      </div>
                    </div>
                  </div>

                  {/* Super Admin Granular Management: Institutes & Batches */}
                  <div className="pt-4 border-t border-[#E5DACE] dark:border-[#333] space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-[#171613] dark:text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                        <Building2 className="h-4 w-4 text-[#7C4DEF]" />
                        Granular Institute &amp; Batch Thresholds Manager
                      </h4>
                      <button
                        type="button"
                        onClick={fetchBatchSettingsAndInstitutes}
                        className="text-[11px] text-[#7C4DEF] hover:underline font-mono cursor-pointer flex items-center gap-1"
                      >
                        <RefreshCw className="h-3 w-3" /> Refresh Institutes
                      </button>
                    </div>

                    {platformInstitutes.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#F0EFEC] dark:bg-[#252525] text-center text-[#625F58] dark:text-[#A19D95] text-xs">
                        No institutes registered yet. Once an institute is created, you can configure custom thresholds for it here.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {platformInstitutes.map((inst) => {
                          const isEditingInst = editingInstThresholdId === inst.id;
                          const hasInstCustom = inst.customMinStudents !== null && inst.customMinStudents !== undefined;
                          const isExpanded = selectedInstIdForBatches === inst.id;

                          return (
                            <div key={inst.id} className="rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFCF7] dark:bg-[#22211E] p-3.5 space-y-3">
                              <div className="flex items-center justify-between flex-wrap gap-2">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-sm text-[#171613] dark:text-white">{inst.name}</span>
                                    <span className="text-[10px] font-mono bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] px-2 py-0.5 rounded font-bold">
                                      {inst.code}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                                    Effective Institute Threshold: <strong className="font-mono text-[#171613] dark:text-white">{inst.effectiveThreshold} students</strong>
                                    {hasInstCustom ? (
                                      <span className="text-amber-700 font-bold ml-1.5">(Custom Override: {inst.customMinStudents})</span>
                                    ) : (
                                      <span className="text-[#625F58] dark:text-[#A19D95] ml-1.5">(Inheriting Global: {globalBatchMinStudents})</span>
                                    )}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2">
                                  {isEditingInst ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="number"
                                        min={1}
                                        value={editingInstThresholdVal}
                                        onChange={(e) => setEditingInstThresholdVal(Math.max(1, parseInt(e.target.value) || 1))}
                                        className="w-16 px-2 py-1 rounded-lg border border-[#7C4DEF] bg-white dark:bg-[#1E1E1E] text-xs font-mono font-bold text-center outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={isReadOnly}
                                        onClick={() => handleUpdateInstituteThreshold(inst.id, editingInstThresholdVal)}
                                        className={`px-2.5 py-1 rounded-lg text-white text-[10px] font-bold ${
                                          isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] cursor-pointer'
                                        }`}
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingInstThresholdId(null)}
                                        className="px-2 py-1 text-[#625F58] dark:text-[#A19D95] text-[10px]"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingInstThresholdId(inst.id);
                                          setEditingInstThresholdVal(inst.effectiveThreshold || 20);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-[#F0EFEC] dark:bg-[#252525] hover:bg-[#E5DACE] dark:hover:bg-[#333] text-[#171613] dark:text-white text-[11px] font-semibold cursor-pointer border border-[#E5DACE] dark:border-[#333]"
                                      >
                                        {hasInstCustom ? 'Edit Override' : 'Set Custom Override'}
                                      </button>
                                      {hasInstCustom && (
                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={() => handleUpdateInstituteThreshold(inst.id, null)}
                                          className={`px-2 py-1 text-[10px] ${
                                            isReadOnly ? 'text-zinc-400 cursor-not-allowed' : 'text-rose-600 hover:underline cursor-pointer'
                                          }`}
                                        >
                                          Reset to Global
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => setSelectedInstIdForBatches(isExpanded ? null : inst.id)}
                                    className="px-2.5 py-1 rounded-lg bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] text-[11px] font-bold cursor-pointer flex items-center gap-1"
                                  >
                                    <span>Batches ({inst.batches?.length || 0})</span>
                                    {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                  </button>
                                </div>
                              </div>

                              {/* Batches Table under this Institute */}
                              {isExpanded && (
                                <div className="mt-2 pt-2 border-t border-[#E5DACE] dark:border-[#333] space-y-2">
                                  <h6 className="text-[10px] font-bold font-mono text-[#625F58] dark:text-[#A19D95] uppercase">
                                    Individual Batches in {inst.name}
                                  </h6>

                                  {(!inst.batches || inst.batches.length === 0) ? (
                                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] italic py-1">No active batches created in this institute yet.</p>
                                  ) : (
                                    <div className="overflow-x-auto rounded-lg border border-[#E5DACE] dark:border-[#333]">
                                      <table className="w-full text-left text-[11px]">
                                        <thead className="bg-[#F0EFEC] dark:bg-[#252525] text-[#171613] dark:text-white font-mono text-[10px] uppercase border-b border-[#E5DACE] dark:border-[#333]">
                                          <tr>
                                            <th className="p-2">Batch Name</th>
                                            <th className="p-2">Course</th>
                                            <th className="p-2">Status</th>
                                            <th className="p-2">Enrolled</th>
                                            <th className="p-2">Effective Threshold</th>
                                            <th className="p-2 text-right">Super Admin Action</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333] bg-white dark:bg-[#1E1E1E]">
                                          {inst.batches.map((b: any) => {
                                            const isEditingBatch = editingBatchThresholdId === b.id;
                                            const hasBatchCustom = b.customMinStudents !== null && b.customMinStudents !== undefined;

                                            return (
                                              <tr key={b.id} className="hover:bg-[#FCF8F5] dark:hover:bg-[#252525] dark:bg-[#1C1B18]">
                                                <td className="p-2 font-bold text-[#171613] dark:text-white">{b.name}</td>
                                                <td className="p-2 text-[#625F58] dark:text-[#A19D95]">{b.courseOrSubject}</td>
                                                <td className="p-2">
                                                  <span className={`px-2 py-0.5 rounded-full font-bold font-mono text-[9px] uppercase ${
                                                    b.status === 'active' 
                                                      ? 'bg-[#DCEDE2] text-[#065F46]' 
                                                      : 'bg-amber-100 text-amber-800'
                                                  }`}>
                                                    {b.status === 'active' ? 'Active' : `Forming (${b.studentsNeeded} needed)`}
                                                  </span>
                                                </td>
                                                <td className="p-2 font-mono font-bold text-[#7C4DEF]">{b.enrolledCount} students</td>
                                                <td className="p-2">
                                                  <span className="font-mono font-bold text-[#171613] dark:text-white">{b.effectiveThreshold} students</span>
                                                  {hasBatchCustom && (
                                                    <span className="text-[9px] text-amber-700 font-bold block">Batch Custom: {b.customMinStudents}</span>
                                                  )}
                                                </td>
                                                <td className="p-2 text-right">
                                                  {isEditingBatch ? (
                                                    <div className="flex items-center justify-end gap-1.5">
                                                      <input
                                                        type="number"
                                                        min={1}
                                                        value={editingBatchThresholdVal}
                                                        onChange={(e) => setEditingBatchThresholdVal(Math.max(1, parseInt(e.target.value) || 1))}
                                                        className="w-14 px-1.5 py-0.5 rounded border border-[#7C4DEF] text-xs font-mono font-bold text-center outline-none"
                                                      />
                                                      <button
                                                        type="button"
                                                        disabled={isReadOnly}
                                                        onClick={() => handleUpdateBatchThreshold(inst.id, b.id, editingBatchThresholdVal)}
                                                        className={`px-2 py-0.5 rounded text-white text-[9px] font-bold ${
                                                          isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] cursor-pointer'
                                                        }`}
                                                      >
                                                        Save
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => setEditingBatchThresholdId(null)}
                                                        className="px-1 text-[9px] text-[#625F58] dark:text-[#A19D95]"
                                                      >
                                                        Cancel
                                                      </button>
                                                    </div>
                                                  ) : (
                                                    <div className="flex items-center justify-end gap-1.5">
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          setEditingBatchThresholdId(b.id);
                                                          setEditingBatchThresholdVal(b.effectiveThreshold || 20);
                                                        }}
                                                        className="text-[10px] text-[#7C4DEF] hover:underline font-bold cursor-pointer"
                                                      >
                                                        {hasBatchCustom ? 'Edit Override' : 'Set Batch Override'}
                                                      </button>
                                                      {hasBatchCustom && (
                                                        <button
                                                          type="button"
                                                          disabled={isReadOnly}
                                                          onClick={() => handleUpdateBatchThreshold(inst.id, b.id, null)}
                                                          className={`text-[9px] ${
                                                            isReadOnly ? 'text-zinc-400 cursor-not-allowed' : 'text-rose-600 hover:underline cursor-pointer'
                                                          }`}
                                                        >
                                                          Reset
                                                        </button>
                                                      )}
                                                    </div>
                                                  )}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* CMS TAB */}
            {adminTab === 'cms' && (
              <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FFFFFF] dark:bg-[#1E1E1E] p-6 text-xs text-left space-y-6 animate-fade-in shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5DACE] dark:border-[#333] pb-4">
                  <div>
                    <h3 className="text-base font-bold text-[#171613] dark:text-white flex items-center gap-2">
                      <Grid className="h-5 w-5 text-[#7C4DEF]" />
                      Main Site Branding, SEO, Content & Media Manager
                    </h3>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                      Control the main site logo, favicon, name, slogan, brand colors, SEO tags, main context, and all platform illustrations live from Super Admin.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => setCms({ ...DEFAULT_CMS_CONTENT })}
                      className="rounded-xl px-3.5 py-2 text-xs font-semibold border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#252420] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Reset Defaults
                    </button>
                    <button 
                      disabled={isReadOnly}
                      onClick={() => handleSaveConfigs('cms')}
                      className={`rounded-xl px-5 py-2 text-xs font-bold text-white shadow-xs transition-colors flex items-center gap-1.5 ${
                        isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                      }`}
                      id="btn-cms-save-top"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save & Publish Live</span>
                    </button>
                  </div>
                </div>

                {/* Sub-Navigation Pills */}
                <div className="flex flex-wrap gap-2 border-b border-[#E5DACE] dark:border-[#333] pb-3">
                  {[
                    { id: 'branding', label: '1. Brand Identity & Colors' },
                    { id: 'seo', label: '2. Title, Meta Tags & SEO' },
                    { id: 'content', label: '3. All Main Context & Copy' },
                    { id: 'images', label: '4. All Site Images & Mascots' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCmsSubTab(t.id as any)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        cmsSubTab === t.id
                          ? 'bg-[#7C4DEF] text-white shadow-xs'
                          : 'bg-[#FCF8F5] dark:bg-[#252420] text-[#625F58] dark:text-[#A19D95] border border-[#E5DACE] dark:border-[#333] hover:text-[#171613] dark:hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* SECTION 1: BRAND IDENTITY, LOGO, FAVICON, NAME, SLOGAN & BRAND COLOURS */}
                {cmsSubTab === 'branding' && (
                  <div className="space-y-6 animate-fade-in">
                    {/* Live Brand Header Preview Banner */}
                    <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#181715] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      {cms.logoType === 'image' ? (
                        <div className="flex items-center gap-3">
                          {(cms.fullLogoUrl || cms.logoUrl) ? (
                            <img 
                              src={cms.fullLogoUrl || cms.logoUrl} 
                              alt="Logo Preview" 
                              className="h-10 max-h-12 w-auto max-w-[240px] sm:max-w-[280px] object-contain rounded-lg border border-[#E5DACE] dark:border-[#333] bg-white/5 p-1" 
                            />
                          ) : (
                            <div className="h-10 px-4 rounded-lg flex items-center gap-2 border border-dashed border-[#7C4DEF] bg-[#7C4DEF]/10 text-xs font-semibold text-[#7C4DEF]">
                              <ImageIcon className="h-4 w-4" />
                              <span>No Complete Image Logo Uploaded Yet</span>
                            </div>
                          )}
                          <div>
                            <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-purple-500/10 text-[#7C4DEF] font-bold">
                              Complete Image Logo Mode
                            </span>
                            <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                              {cms.siteSlogan || cms.siteTagline || 'Minimal AI-First Learning Ecosystem'}
                            </p>
                          </div>
                        </div>
                      ) : cms.logoType === 'text' ? (
                        <div className="flex items-center gap-3">
                          <div>
                            <div className="font-sans text-base font-bold tracking-tight text-[#171613] dark:text-white flex items-center gap-0.5">
                              {cms.siteNamePrimary || cms.siteNameAccent ? (
                                <>
                                  <span>{cms.siteNamePrimary}</span>
                                  <span style={{ color: cms.brandPrimaryColor || '#7C4DEF' }}>{cms.siteNameAccent}</span>
                                </>
                              ) : (
                                <span>{cms.siteName || 'EliteLearnX'}</span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                              {cms.siteSlogan || cms.siteTagline || 'Minimal AI-First Learning Ecosystem'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          {cms.logoUrl ? (
                            <img src={cms.logoUrl} alt="Logo Preview" className="h-9 w-9 object-contain rounded-lg border border-[#E5DACE] bg-white p-0.5" />
                          ) : (
                            <div
                              className="h-9 w-9 rounded-lg flex items-center justify-center text-white shadow-xs"
                              style={{ backgroundColor: cms.brandPrimaryColor || '#7C4DEF' }}
                            >
                              <Sparkles className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <div className="font-sans text-base font-bold tracking-tight text-[#171613] dark:text-white flex items-center gap-0.5">
                              {cms.siteNamePrimary || cms.siteNameAccent ? (
                                <>
                                  <span>{cms.siteNamePrimary}</span>
                                  <span style={{ color: cms.brandPrimaryColor || '#7C4DEF' }}>{cms.siteNameAccent}</span>
                                </>
                              ) : (
                                <span>{cms.siteName || 'EliteLearnX'}</span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                              {cms.siteSlogan || cms.siteTagline || 'Minimal AI-First Learning Ecosystem'}
                            </p>
                          </div>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <span
                          className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white shadow-2xs"
                          style={{ backgroundColor: cms.brandPrimaryColor || '#7C4DEF' }}
                        >
                          Primary ({cms.brandPrimaryColor || '#7C4DEF'})
                        </span>
                        <span
                          className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white shadow-2xs"
                          style={{ backgroundColor: cms.brandSecondaryColor || '#6337D6' }}
                        >
                          Secondary ({cms.brandSecondaryColor || '#6337D6'})
                        </span>
                      </div>
                    </div>

                    {/* Logo Display Format (Style) Selector */}
                    <div className="rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
                        <div>
                          <label className="text-xs font-mono text-[#171613] dark:text-white font-bold uppercase block">
                            Logo Display Format (Style)
                          </label>
                          <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                            Choose how your brand logo appears in the top header and site navigation.
                          </p>
                        </div>
                        <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-[#7C4DEF]/10 text-[#7C4DEF] border border-[#7C4DEF]/30 self-start sm:self-auto">
                          Active: {cms.logoType === 'image' ? 'Complete Image Logo' : cms.logoType === 'text' ? 'Logo Text Only' : 'Icon + Text'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {/* Option 1: Icon + Text */}
                        <button
                          type="button"
                          onClick={() => setCms({ ...cms, logoType: 'icon_text' })}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            (!cms.logoType || cms.logoType === 'icon_text')
                              ? 'border-[#7C4DEF] bg-[#7C4DEF]/10 ring-2 ring-[#7C4DEF]/40 shadow-xs'
                              : 'border-[#E5DACE] dark:border-[#333] hover:border-gray-400 bg-white dark:bg-[#181715]'
                          }`}
                        >
                          <div className="p-2 rounded-lg bg-[#7C4DEF] text-white shrink-0 mt-0.5">
                            <Sparkles className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-xs text-[#171613] dark:text-white">Icon + Text Logo</div>
                            <div className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-0.5 leading-snug">
                              Square emblem/icon alongside your stylized site name text.
                            </div>
                          </div>
                        </button>

                        {/* Option 2: Complete Image Logo */}
                        <button
                          type="button"
                          onClick={() => setCms({ ...cms, logoType: 'image' })}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            cms.logoType === 'image'
                              ? 'border-[#7C4DEF] bg-[#7C4DEF]/10 ring-2 ring-[#7C4DEF]/40 shadow-xs'
                              : 'border-[#E5DACE] dark:border-[#333] hover:border-gray-400 bg-white dark:bg-[#181715]'
                          }`}
                        >
                          <div className="p-2 rounded-lg bg-emerald-600 text-white shrink-0 mt-0.5">
                            <ImageIcon className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-xs text-[#171613] dark:text-white">Complete Image Logo</div>
                            <div className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-0.5 leading-snug">
                              Full brand image banner/PNG/SVG only (no duplicate text appended).
                            </div>
                          </div>
                        </button>

                        {/* Option 3: Logo Text Only */}
                        <button
                          type="button"
                          onClick={() => setCms({ ...cms, logoType: 'text' })}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            cms.logoType === 'text'
                              ? 'border-[#7C4DEF] bg-[#7C4DEF]/10 ring-2 ring-[#7C4DEF]/40 shadow-xs'
                              : 'border-[#E5DACE] dark:border-[#333] hover:border-gray-400 bg-white dark:bg-[#181715]'
                          }`}
                        >
                          <div className="p-2 rounded-lg bg-indigo-600 text-white shrink-0 mt-0.5">
                            <Type className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-xs text-[#171613] dark:text-white">Logo Text Only</div>
                            <div className="text-[10px] text-[#625F58] dark:text-[#A19D95] mt-0.5 leading-snug">
                              Clean stylized text with Primary + Accent coloring without icon.
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* Complete Image Logo (Full Brand Banner / Logo Image) */}
                    <div className={`p-4 rounded-2xl border transition-all ${
                      cms.logoType === 'image'
                        ? 'border-emerald-500/60 bg-emerald-500/5 ring-1 ring-emerald-500/30'
                        : 'border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18]'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <ImageIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <label className="text-xs font-mono text-[#171613] dark:text-white font-bold uppercase">
                            Complete Image Logo (Full Brand Image / Banner)
                          </label>
                        </div>
                        {cms.logoType === 'image' && (
                          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-500/30">
                            Currently Active in Header
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mb-3">
                        Upload or link your full brand logo image (PNG / SVG / JPEG). In "Complete Image Logo" mode, this will be displayed across the header and navigation without extra text.
                      </p>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          value={cms.fullLogoUrl || ''}
                          onChange={(e) => setCms({ ...cms, fullLogoUrl: e.target.value })}
                          placeholder="https://.../brand-full-logo.png or upload image below"
                          className="flex-1 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#181715] p-2.5 text-xs text-[#171613] dark:text-white outline-none focus:border-emerald-500"
                        />
                        <div className="flex items-center gap-2">
                          <label className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white cursor-pointer transition-colors shrink-0 flex items-center gap-1.5 shadow-xs">
                            <Upload className="h-3.5 w-3.5" />
                            Upload Full Logo
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    setCms({ ...cms, fullLogoUrl: reader.result });
                                  }
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                          </label>
                          {cms.fullLogoUrl && (
                            <button
                              type="button"
                              onClick={() => setCms({ ...cms, fullLogoUrl: '' })}
                              className="p-2.5 rounded-xl bg-[#FBE8E6] text-[#B42318] hover:opacity-80 cursor-pointer"
                              title="Clear Complete Image Logo"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {cms.fullLogoUrl && (
                        <div className="mt-3 p-3 rounded-xl bg-white dark:bg-[#141414] border border-[#E5DACE] dark:border-[#333] flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <span className="text-[10px] font-mono text-[#8A867D] uppercase">Preview:</span>
                            <img
                              src={cms.fullLogoUrl}
                              alt="Full Logo Preview"
                              className="h-9 max-h-10 w-auto max-w-[220px] object-contain rounded"
                            />
                          </div>
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            Ready to render cleanly
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Site Name & Slogan */}
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Full Site Name</label>
                        <input
                          type="text"
                          value={cms.siteName || ''}
                          onChange={(e) => setCms({ ...cms, siteName: e.target.value })}
                          placeholder="EliteLearnX"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Logo Text Part 1 (Primary)</label>
                        <input
                          type="text"
                          value={cms.siteNamePrimary ?? ''}
                          onChange={(e) => setCms({ ...cms, siteNamePrimary: e.target.value })}
                          placeholder="Elite"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Logo Text Part 2 (Colored Accent)</label>
                        <input
                          type="text"
                          value={cms.siteNameAccent ?? ''}
                          onChange={(e) => setCms({ ...cms, siteNameAccent: e.target.value })}
                          placeholder="LearnX"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Main Site Slogan</label>
                        <input
                          type="text"
                          value={cms.siteSlogan || ''}
                          onChange={(e) => setCms({ ...cms, siteSlogan: e.target.value })}
                          placeholder="Turn YouTube Videos & Documents Into Study Material"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Brand Tagline / Subtitle</label>
                        <input
                          type="text"
                          value={cms.siteTagline || ''}
                          onChange={(e) => setCms({ ...cms, siteTagline: e.target.value })}
                          placeholder="Minimal AI-First Learning Ecosystem"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    {/* Main Site Logo & Favicon (URL + File Upload) */}
                    <div className="grid gap-6 sm:grid-cols-2 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                      <div className="space-y-2">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block">
                          Square Emblem / Icon Logo (Used for Icon + Text mode)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={cms.logoUrl || ''}
                            onChange={(e) => setCms({ ...cms, logoUrl: e.target.value })}
                            placeholder="https://... or upload square icon (leave blank for default sparkle icon)"
                            className="flex-1 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                          />
                          <label className="px-3 py-2.5 rounded-xl bg-[#F0EFEC] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-xs font-bold text-[#171613] dark:text-white cursor-pointer hover:border-[#7C4DEF] shrink-0">
                            Upload
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    setCms({ ...cms, logoUrl: reader.result });
                                  }
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                          </label>
                          {cms.logoUrl && (
                            <button
                              type="button"
                              onClick={() => setCms({ ...cms, logoUrl: '' })}
                              className="p-2.5 rounded-xl bg-[#FBE8E6] text-[#B42318] hover:opacity-80 cursor-pointer"
                              title="Clear custom logo"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block">Browser Favicon (Image URL or Upload)</label>
                        <div className="flex items-center gap-2.5">
                          {/* Live Favicon Preview Thumbnail */}
                          <div className="w-10 h-10 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#F0EFEC] dark:bg-[#252420] flex items-center justify-center shrink-0 overflow-hidden shadow-2xs" title="Live Favicon Preview">
                            {cms.faviconUrl ? (
                              <img src={cms.faviconUrl} alt="Favicon Preview" className="w-6 h-6 object-contain" />
                            ) : (
                              <Sparkles className="w-5 h-5 text-[#7C4DEF]" />
                            )}
                          </div>

                          <input
                            type="text"
                            value={cms.faviconUrl || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCms({ ...cms, faviconUrl: val });
                              updateFaviconInDom(val, cms.brandPrimaryColor, cms.brandSecondaryColor);
                            }}
                            placeholder="https://.../favicon.png or upload (leave blank for dynamic brand SVG)"
                            className="flex-1 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                          />
                          <label className="px-3 py-2.5 rounded-xl bg-[#F0EFEC] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-xs font-bold text-[#171613] dark:text-white cursor-pointer hover:border-[#7C4DEF] shrink-0">
                            Upload
                            <input
                              type="file"
                              accept="image/*,.ico"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    const nextFav = reader.result;
                                    setCms({ ...cms, faviconUrl: nextFav });
                                    updateFaviconInDom(nextFav, cms.brandPrimaryColor, cms.brandSecondaryColor);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                          </label>
                          {cms.faviconUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setCms({ ...cms, faviconUrl: '' });
                                updateFaviconInDom('', cms.brandPrimaryColor, cms.brandSecondaryColor);
                              }}
                              className="p-2.5 rounded-xl bg-[#FBE8E6] text-[#B42318] hover:opacity-80 cursor-pointer"
                              title="Clear custom favicon (restore default SVG)"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Brand Colours & Presets */}
                    <div className="pt-2 border-t border-[#E5DACE] dark:border-[#333] space-y-4">
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block">Main Site Brand Colours</label>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="flex items-center gap-3 p-3 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18]">
                          <input
                            type="color"
                            value={cms.brandPrimaryColor || '#7C4DEF'}
                            onChange={(e) => setCms({ ...cms, brandPrimaryColor: e.target.value })}
                            className="h-10 w-14 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                          />
                          <div className="flex-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-[#625F58] dark:text-[#A19D95] block">Primary Brand Colour</span>
                            <input
                              type="text"
                              value={cms.brandPrimaryColor || '#7C4DEF'}
                              onChange={(e) => setCms({ ...cms, brandPrimaryColor: e.target.value })}
                              className="w-full mt-1 rounded-lg border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#252420] px-2.5 py-1.5 font-mono text-xs text-[#171613] dark:text-white"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-3 p-3 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18]">
                          <input
                            type="color"
                            value={cms.brandSecondaryColor || '#6337D6'}
                            onChange={(e) => setCms({ ...cms, brandSecondaryColor: e.target.value })}
                            className="h-10 w-14 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                          />
                          <div className="flex-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-[#625F58] dark:text-[#A19D95] block">Secondary / Hover Brand Colour</span>
                            <input
                              type="text"
                              value={cms.brandSecondaryColor || '#6337D6'}
                              onChange={(e) => setCms({ ...cms, brandSecondaryColor: e.target.value })}
                              className="w-full mt-1 rounded-lg border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#252420] px-2.5 py-1.5 font-mono text-xs text-[#171613] dark:text-white"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Quick Color Presets */}
                      <div>
                        <span className="text-[10px] font-mono text-[#625F58] dark:text-[#A19D95] uppercase font-bold block mb-2">Quick Brand Theme Presets</span>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setCms({ ...cms, brandPrimaryColor: '#7C4DEF', brandSecondaryColor: '#6337D6' })}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#252420] hover:border-[#7C4DEF] text-xs font-semibold cursor-pointer"
                          >
                            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: '#7C4DEF' }} />
                            <span>Signature Violet (Default)</span>
                          </button>
                          {BRAND_COLOR_PRESETS.map((preset) => (
                            <button
                              key={preset.name}
                              type="button"
                              onClick={() => setCms({ ...cms, brandPrimaryColor: preset.primary, brandSecondaryColor: preset.secondary })}
                              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#252420] hover:border-[#7C4DEF] text-xs font-semibold cursor-pointer"
                            >
                              <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: preset.primary }} />
                              <span>{preset.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SECTION 2: SEO, BROWSER TITLE, META TAGS & SOCIAL SHARING */}
                {cmsSubTab === 'seo' && (
                  <div className="space-y-5 animate-fade-in">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Browser Page Title (&lt;title&gt;)</label>
                        <input
                          type="text"
                          value={cms.siteTitle || ''}
                          onChange={(e) => setCms({ ...cms, siteTitle: e.target.value })}
                          placeholder="EliteLearnX AI Notes | Turn YouTube Videos Into Study Material"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">SEO Keywords / Tags (Comma-separated)</label>
                        <input
                          type="text"
                          value={cms.metaKeywords || ''}
                          onChange={(e) => setCms({ ...cms, metaKeywords: e.target.value })}
                          placeholder="AI notes, study notes generator, YouTube to notes, flashcards, mind map"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Meta Description</label>
                      <textarea
                        rows={2}
                        value={cms.metaDescription || ''}
                        onChange={(e) => setCms({ ...cms, metaDescription: e.target.value })}
                        placeholder="Turn any YouTube video, PDF, or audio lecture into premium study notes..."
                        className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-3 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">OpenGraph / Social Share Title</label>
                        <input
                          type="text"
                          value={cms.ogTitle || ''}
                          onChange={(e) => setCms({ ...cms, ogTitle: e.target.value })}
                          placeholder="EliteLearnX | AI-First Academic Learning Ecosystem"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">OpenGraph Social Preview Image URL</label>
                        <input
                          type="text"
                          value={cms.ogImageUrl || ''}
                          onChange={(e) => setCms({ ...cms, ogImageUrl: e.target.value })}
                          placeholder="/assets/aistudio/..."
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">OpenGraph / Social Share Description</label>
                      <textarea
                        rows={2}
                        value={cms.ogDescription || ''}
                        onChange={(e) => setCms({ ...cms, ogDescription: e.target.value })}
                        className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-3 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  </div>
                )}

                {/* SECTION 3: ALL MAIN CONTEXT, HERO, AUTH, FOOTER & POLICIES */}
                {cmsSubTab === 'content' && (
                  <div className="space-y-6 animate-fade-in">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Main Home Hero Heading</label>
                        <input
                          type="text"
                          value={cms.heroTitle}
                          onChange={(e) => setCms({ ...cms, heroTitle: e.target.value })}
                          placeholder="What do you want to learn?"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Main Home Hero Subtitle</label>
                        <input
                          type="text"
                          value={cms.heroSubtitle}
                          onChange={(e) => setCms({ ...cms, heroSubtitle: e.target.value })}
                          placeholder="Paste a topic, text, YouTube link, or upload your study documents..."
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Composer Input Placeholder</label>
                        <input
                          type="text"
                          value={cms.inputPlaceholder || ''}
                          onChange={(e) => setCms({ ...cms, inputPlaceholder: e.target.value })}
                          placeholder="Paste your topic, text, YouTube link..."
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Primary Generate Button Label</label>
                        <input
                          type="text"
                          value={cms.generateButtonText || ''}
                          onChange={(e) => setCms({ ...cms, generateButtonText: e.target.value })}
                          placeholder="Generate"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Footer Tagline / Copyright Suffix</label>
                        <input
                          type="text"
                          value={cms.footerCopyrightText || ''}
                          onChange={(e) => setCms({ ...cms, footerCopyrightText: e.target.value })}
                          placeholder="Minimal AI-First Learning Ecosystem"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    {/* Login & Register Screen Copy */}
                    <div className="grid gap-4 sm:grid-cols-4 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Sign-In Heading</label>
                        <input
                          type="text"
                          value={cms.authWelcomeTitle || ''}
                          onChange={(e) => setCms({ ...cms, authWelcomeTitle: e.target.value })}
                          placeholder="Welcome Back"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Sign-In Subtitle</label>
                        <input
                          type="text"
                          value={cms.authWelcomeSubtitle || ''}
                          onChange={(e) => setCms({ ...cms, authWelcomeSubtitle: e.target.value })}
                          placeholder="Sign in to access your saved notes"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Register Heading</label>
                        <input
                          type="text"
                          value={cms.authCreateTitle || ''}
                          onChange={(e) => setCms({ ...cms, authCreateTitle: e.target.value })}
                          placeholder="Create Account"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Register Subtitle</label>
                        <input
                          type="text"
                          value={cms.authCreateSubtitle || ''}
                          onChange={(e) => setCms({ ...cms, authCreateSubtitle: e.target.value })}
                          placeholder="Get free study credits and sync across devices"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    {/* About, Features, Contact & Corporate Policies */}
                    <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-[#E5DACE] dark:border-[#333]">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">About Us Content</label>
                        <textarea
                          rows={3}
                          value={cms.aboutText || ''}
                          onChange={(e) => setCms({ ...cms, aboutText: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-3 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Platform Features Summary</label>
                        <textarea
                          rows={3}
                          value={cms.featuresText || ''}
                          onChange={(e) => setCms({ ...cms, featuresText: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-3 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Support Contact Email</label>
                        <input
                          type="text"
                          value={cms.contactEmail}
                          onChange={(e) => setCms({ ...cms, contactEmail: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Corporate Address</label>
                        <input
                          type="text"
                          value={cms.contactAddress || ''}
                          onChange={(e) => setCms({ ...cms, contactAddress: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Terms of Service</label>
                        <textarea
                          rows={3}
                          value={cms.termsText}
                          onChange={(e) => setCms({ ...cms, termsText: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[11px] text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Privacy Policy</label>
                        <textarea
                          rows={3}
                          value={cms.privacyText || ''}
                          onChange={(e) => setCms({ ...cms, privacyText: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[11px] text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block mb-1">Refund Policy</label>
                        <textarea
                          rows={3}
                          value={cms.refundText || ''}
                          onChange={(e) => setCms({ ...cms, refundText: e.target.value })}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] p-2.5 text-[11px] text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SECTION 4: ALL SITE IMAGES & MASCOT ILLUSTRATIONS */}
                {cmsSubTab === 'images' && (
                  <div className="space-y-4 animate-fade-in">
                    <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                      Customize every visual illustration across the home page, generation screen, and study workspace tools. Paste an image URL or upload directly from your computer.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {([
                        { key: 'heroMascotImageUrl', label: '1. Main Home Hero Mascot Image', fallback: DEFAULT_CMS_CONTENT.heroMascotImageUrl },
                        { key: 'generatingMascotImageUrl', label: '2. AI Generation Loading Screen Image', fallback: DEFAULT_CMS_CONTENT.generatingMascotImageUrl },
                        { key: 'notesMascotImageUrl', label: '3. Study Notes Header Mascot Image', fallback: DEFAULT_CMS_CONTENT.notesMascotImageUrl },
                        { key: 'handwrittenMascotImageUrl', label: '4. Handwritten Notes 3D Book Image', fallback: DEFAULT_CMS_CONTENT.handwrittenMascotImageUrl },
                        { key: 'quizMascotImageUrl', label: '5. Quiz Assessment Mascot Image', fallback: DEFAULT_CMS_CONTENT.quizMascotImageUrl },
                        { key: 'flashcardsMascotImageUrl', label: '6. Flashcard Deck Mascot Image', fallback: DEFAULT_CMS_CONTENT.flashcardsMascotImageUrl },
                        { key: 'mindmapMascotImageUrl', label: '7. Concept Mind Map Mascot Image', fallback: DEFAULT_CMS_CONTENT.mindmapMascotImageUrl },
                        { key: 'learningPathMascotImageUrl', label: '8. Interactive Learning Path Mascot Image', fallback: DEFAULT_CMS_CONTENT.learningPathMascotImageUrl }
                      ] as const).map((imgField) => {
                        const currentVal = (cms as any)[imgField.key] || '';
                        const previewSrc = currentVal || imgField.fallback;
                        return (
                          <div key={imgField.key} className="p-4 rounded-2xl border border-[#E5DACE] dark:border-[#333] bg-[#FCF8F5] dark:bg-[#1C1B18] flex items-center gap-4">
                            <div className="h-16 w-16 rounded-xl bg-white dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] flex items-center justify-center shrink-0 overflow-hidden p-1">
                              <img src={previewSrc} alt={imgField.label} className="max-h-full max-w-full object-contain" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2">
                              <label className="text-[10px] font-mono text-[#171613] dark:text-white font-bold uppercase block truncate">
                                {imgField.label}
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={currentVal}
                                  onChange={(e) => setCms({ ...cms, [imgField.key]: e.target.value })}
                                  placeholder="Image URL or upload..."
                                  className="flex-1 min-w-0 rounded-lg border border-[#E5DACE] dark:border-[#333] bg-white dark:bg-[#252420] px-2.5 py-1.5 text-xs text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                                />
                                <label className="px-2.5 py-1.5 rounded-lg bg-[#F0EFEC] dark:bg-[#2A2926] border border-[#E5DACE] dark:border-[#333] text-[11px] font-bold text-[#171613] dark:text-white cursor-pointer hover:border-[#7C4DEF] shrink-0">
                                  Upload
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (!file) return;
                                      const reader = new FileReader();
                                      reader.onload = () => {
                                        if (typeof reader.result === 'string') {
                                          setCms({ ...cms, [imgField.key]: reader.result });
                                        }
                                      };
                                      reader.readAsDataURL(file);
                                    }}
                                  />
                                </label>
                                {currentVal && currentVal !== imgField.fallback && (
                                  <button
                                    type="button"
                                    onClick={() => setCms({ ...cms, [imgField.key]: imgField.fallback })}
                                    className="px-2 py-1.5 rounded-lg bg-[#FBE8E6] text-[#B42318] text-[10px] font-bold cursor-pointer shrink-0"
                                    title="Restore default illustration"
                                  >
                                    Default
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-[#E5DACE] dark:border-[#333] flex items-center justify-between">
                  <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                    Changes apply live across the entire platform immediately upon saving.
                  </span>
                  <button 
                    disabled={isReadOnly}
                    onClick={() => handleSaveConfigs('cms')}
                    className={`rounded-xl px-6 py-2.5 text-xs font-bold text-white shadow-xs transition-colors flex items-center gap-2 ${
                      isReadOnly ? 'bg-zinc-400 cursor-not-allowed opacity-60' : 'bg-[#7C4DEF] hover:bg-[#6337D6] cursor-pointer'
                    }`}
                    id="btn-cms-save"
                  >
                    <Save className="h-4 w-4" />
                    <span>Save & Publish All Branding & CMS Settings</span>
                  </button>
                </div>
              </div>
            )}

            
          </main>

        </div>

      </div>
    </div>
  );
}
