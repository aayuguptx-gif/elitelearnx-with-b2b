import React, { useState, useEffect } from 'react';
import ThemeToggle from './ThemeToggle';
import { User } from '../types';
import { 
  X, 
  User as UserIcon, 
  Mail, 
  Lock, 
  ShieldCheck, 
  Sparkles, 
  Check, 
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Trash2,
  AlertTriangle,
  ChevronDown
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { validateStrongPassword, STRONG_PASSWORD_HINT } from '../utils/validation';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  initialTab?: 'profile' | 'security';
  onLogout?: (notice?: string) => void;
}

export default function AccountModal({
  isOpen,
  onClose,
  user,
  onUpdateUser,
  initialTab = 'profile',
  onLogout
}: AccountModalProps) {
  // Navigation tab state (Profile and Security only)
  const [activeTab, setActiveTab] = useState<'profile' | 'security'>(
    initialTab === 'security' ? 'security' : 'profile'
  );

  // Profile Form states
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [userType, setUserType] = useState(user?.userType || '');
  const [studyField, setStudyField] = useState(user?.studyField || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || 'English');
  const [customLanguage, setCustomLanguage] = useState(user?.customLanguage || '');
  const [preparationGoals, setPreparationGoals] = useState<string[]>(user?.preparationGoals || []);
  const [discoverySource, setDiscoverySource] = useState(user?.discoverySource || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Password Form states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Danger Zone / Account Deletion states
  const [acknowledgeDeletion, setAcknowledgeDeletion] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Synchronize initialTab when modal opens or initialTab prop changes
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab === 'security' ? 'security' : 'profile');
    }
  }, [isOpen, initialTab]);

  // Reset password form fields whenever modal closes or tab switches
  useEffect(() => {
    if (!isOpen || activeTab !== 'security') {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg(null);
    }
  }, [isOpen, activeTab]);

  // Synchronize profile form fields when user prop updates
  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
      setUserType(user.userType || '');
      setStudyField(user.studyField || '');
      setPreferredLanguage(user.preferredLanguage || 'English');
      setCustomLanguage(user.customLanguage || '');
      setPreparationGoals(user.preparationGoals || []);
      setDiscoverySource(user.discoverySource || '');
    }
  }, [user]);

  // Debug logging
  useEffect(() => {
    if (isOpen) {
      console.log(`[ACCOUNT MODAL RENDER]\ntab=${activeTab}`);
    }
  }, [isOpen, activeTab]);

  if (!isOpen) {
    return null;
  }

  // ------------------------------------------
  // Profile Handlers
  // ------------------------------------------
  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preferredLanguage === 'Other' && !customLanguage.trim()) {
      setProfileMsg({ type: 'error', text: 'Please enter a language name when Other is selected.' });
      return;
    }
    setProfileSaving(true);
    setProfileMsg(null);

    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/auth/update-profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name,
          email,
          userType,
          studyField,
          preferredLanguage,
          customLanguage,
          preparationGoals,
          discoverySource
        })
      });

      const data = await res.json();
      if (res.ok && data.user) {
        onUpdateUser(data.user);
        setProfileMsg({ type: 'success', text: 'Profile & learning preferences updated successfully.' });
      } else {
        setProfileMsg({ type: 'error', text: data.error || 'Failed to update profile.' });
      }
    } catch (err: any) {
      setProfileMsg({ type: 'error', text: err.message || 'Network error updating profile.' });
    } finally {
      setProfileSaving(false);
    }
  };

  // ------------------------------------------
  // Security Handlers
  // ------------------------------------------
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    const passCheck = validateStrongPassword(newPassword);
    if (!passCheck.isValid) {
      setPasswordMsg({ type: 'error', text: passCheck.error || 'Password must meet security requirements.' });
      return;
    }

    setPasswordSaving(true);
    setPasswordMsg(null);

    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          current: currentPassword,
          next: newPassword,
          confirm: confirmPassword
        })
      });

      const data = await res.json();
      if (res.ok) {
        setPasswordMsg({ type: 'success', text: 'Password changed successfully! You will be logged out in a moment...' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          if (onLogout) {
            onLogout('Password changed successfully. Please sign in with your new password.');
          } else {
            localStorage.removeItem('token');
            localStorage.removeItem('refresh_token');
            localStorage.removeItem('token_expires_at');
            supabase.auth.signOut().catch(() => {});
            window.location.reload();
          }
          onClose();
        }, 1200);
      } else {
        setPasswordMsg({ type: 'error', text: data.error || 'Failed to change password.' });
      }
    } catch (err: any) {
      setPasswordMsg({ type: 'error', text: err.message || 'Error updating password.' });
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText !== 'DELETE' || deletingAccount) return;

    setDeletingAccount(true);
    setDeleteError('');

    try {
      const token = localStorage.getItem('token') || '';
      const response = await fetch('/api/user/account', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ password: deletePassword })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete account. Please verify your credentials.');
      }

      // Successful cleanup and teardown
      localStorage.removeItem('token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('token_expires_at');
      await supabase.auth.signOut().catch(() => {});
      setShowDeleteModal(false);
      onClose();

      if (onLogout) {
        onLogout();
      } else {
        window.location.reload();
      }
    } catch (err: any) {
      console.error("Account deletion error:", err);
      setDeleteError(err.message || 'An error occurred during account deletion.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-6 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="relative w-full max-w-4xl bg-[#FAF8F5] dark:bg-[#181818] border border-[#E5DACE] dark:border-[#333333] rounded-[28px] shadow-[0_24px_64px_rgba(0,0,0,0.25)] overflow-hidden flex flex-col max-h-[92vh] text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - Standalone Title "Account" */}
        <div className="flex items-center justify-between px-6 sm:px-8 py-5 border-b border-[#E5DACE] dark:border-[#333333] bg-[#F0EFEC] dark:bg-[#1E1C18] shrink-0">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#E9DFFF] text-[#7C4DEF] flex items-center justify-center shrink-0 shadow-xs">
              <UserIcon className="w-7 h-7 text-[#7C4DEF] stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#171613] dark:text-[#FFFFFF] tracking-tight leading-tight">
                Account
              </h2>
              <p className="text-xs text-[#625F58] dark:text-[#A8A29E] mt-0.5 font-medium">
                Manage your personal profile and security credentials
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#F0EFEC] hover:bg-[#E0D8CE] dark:bg-[#2A2A2A] dark:hover:bg-[#333333] text-[#625F58] dark:text-[#FFFFFF] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5 stroke-[2.2]" />
          </button>
        </div>

        {/* Main Body with Left Sidebar Navigation (Profile and Security Only) */}
        <div className="flex flex-col md:flex-row flex-1 overflow-hidden min-h-0 bg-[#FFFFFF] dark:bg-[#181818]">
          {/* Left Sidebar Navigation */}
          <div className="w-full md:w-52 shrink-0 bg-[#F0EFEC] dark:bg-[#1B1916] border-b md:border-b-0 md:border-r border-[#E5DACE] dark:border-[#333333] py-4 md:py-6 px-3 md:px-0 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`relative w-full text-left px-5 md:px-6 py-2.5 rounded-lg md:rounded-none text-xs transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'text-[#7C4DEF] font-bold'
                  : 'text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-[#FFFFFF] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#282622]'
              }`}
            >
              {activeTab === 'profile' && (
                <span className="hidden md:block absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-6 bg-[#7C4DEF] rounded-r-md" />
              )}
              <UserIcon className="w-4 h-4 stroke-[2.2]" />
              <span>Profile</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('security')}
              className={`relative w-full text-left px-5 md:px-6 py-2.5 rounded-lg md:rounded-none text-xs transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap ${
                activeTab === 'security'
                  ? 'text-[#7C4DEF] font-bold'
                  : 'text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-[#FFFFFF] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#282622]'
              }`}
            >
              {activeTab === 'security' && (
                <span className="hidden md:block absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-6 bg-[#7C4DEF] rounded-r-md" />
              )}
              <ShieldCheck className="w-4 h-4 stroke-[2]" />
              <span>Security</span>
            </button>
          </div>

          {/* Right Main Content Area */}
          <div className="flex-1 overflow-y-auto p-6 sm:p-8 bg-[#FFFFFF] dark:bg-[#181818]">
            {/* TAB 1: EDIT PROFILE */}
            {activeTab === 'profile' && (
              <form onSubmit={handleProfileSubmit} className="space-y-6 text-left max-w-2xl">
                {/* Personal Info */}
                <div>
                  <h3 className="text-sm font-bold text-[#171613] dark:text-[#FFFFFF] mb-2">Personal Info</h3>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your Full Name"
                    required
                    className="w-full bg-[#FFFFFF] dark:bg-[#222222] border border-[#D4C8BC] dark:border-[#333333] rounded-xl px-4 py-2.5 text-xs text-[#171613] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#7C4DEF] focus:ring-1 focus:ring-[#7C4DEF]"
                  />

                  <label className="text-[10px] font-bold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block mt-3 mb-1.5">
                    EMAIL ADDRESS
                  </label>
                  <div className="w-full bg-[#F0EFEC] dark:bg-[#222222] border border-[#E0D8CE] dark:border-[#333333] rounded-xl px-4 py-2.5 text-xs text-[#4A463F] dark:text-[#D1CBC5] font-medium flex items-center gap-2.5">
                    <Mail className="w-4 h-4 text-[#8A867D] shrink-0" />
                    <span>{email || 'student@elitelearnx.ai'}</span>
                  </div>
                </div>

                {/* Learning Preferences */}
                <div className="pt-2">
                  <div className="flex items-center gap-1.5 mb-3">
                    <Sparkles className="w-4 h-4 text-[#7C4DEF]" />
                    <h3 className="text-sm font-bold text-[#171613] dark:text-[#FFFFFF]">Learning Preferences</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="text-[10px] font-bold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block mb-1.5">
                        ROLE / EDUCATION LEVEL
                      </label>
                      <div className="relative">
                        <select
                          value={userType}
                          onChange={(e) => setUserType(e.target.value)}
                          className="w-full appearance-none bg-[#EDE8E1] dark:bg-[#222222] border border-[#E0D8CE] dark:border-[#333333] rounded-xl pl-4 pr-9 py-2.5 text-xs text-[#171613] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#7C4DEF]"
                        >
                          <option value="">{userType ? userType : 'Select your level'}</option>
                          <option value="Undergraduate">Undergraduate</option>
                          <option value="High School">High School</option>
                          <option value="Middle School">Middle School</option>
                          <option value="Graduate Student">Graduate Student</option>
                          <option value="Professional">Professional</option>
                          <option value="Educator">Educator</option>
                          <option value="Other">Other</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-[#625F58] dark:text-[#A8A29E] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block mb-1.5">
                        PRIMARY STUDY FIELD
                      </label>
                      <div className="relative">
                        <select
                          value={studyField}
                          onChange={(e) => setStudyField(e.target.value)}
                          className="w-full appearance-none bg-[#EDE8E1] dark:bg-[#222222] border border-[#E0D8CE] dark:border-[#333333] rounded-xl pl-4 pr-9 py-2.5 text-xs text-[#171613] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#7C4DEF]"
                        >
                          <option value="">{studyField ? studyField : 'Select your study field'}</option>
                          <option value="Business & Finance">Business & Finance</option>
                          <option value="Computer Science & Technology">Computer Science & Technology</option>
                          <option value="Science & Mathematics">Science & Mathematics</option>
                          <option value="Arts & Humanities">Arts & Humanities</option>
                          <option value="Other">Other</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-[#625F58] dark:text-[#A8A29E] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {/* Default Explanation Language */}
                  <div className="mt-4">
                    <label className="text-[10px] font-bold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block mb-1.5">
                      DEFAULT EXPLANATION LANGUAGE
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {['English', 'Hindi', 'Hinglish', 'Other'].map((lang) => {
                        const isSel = preferredLanguage === lang;
                        return (
                          <button
                            key={lang}
                            type="button"
                            onClick={() => {
                              setPreferredLanguage(lang);
                              if (lang !== 'Other') {
                                setCustomLanguage('');
                              }
                            }}
                            className={`py-2 px-3 rounded-xl text-xs font-semibold text-center transition-all cursor-pointer ${
                              isSel
                                ? 'bg-[#F5F0FF] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                                : 'bg-[#F0EFEC] dark:bg-[#222222] border border-[#E0D8CE] dark:border-[#333333] text-[#4A463F] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2c2c2c]'
                            }`}
                          >
                            {lang}
                          </button>
                        );
                      })}
                    </div>

                    {preferredLanguage === 'Other' && (
                      <div className="mt-2.5 space-y-1.5">
                        <input
                          type="text"
                          value={customLanguage}
                          onChange={(e) => setCustomLanguage(e.target.value)}
                          placeholder="Enter custom language (e.g. Spanish, Tamil, French)"
                          className="w-full bg-[#FFFFFF] dark:bg-[#222222] border border-[#7C4DEF]/60 rounded-xl px-3.5 py-2 text-xs text-[#171613] dark:text-[#FFFFFF] placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
                        />
                        {(!customLanguage || customLanguage.trim().length === 0) && (
                          <p className="text-[11px] text-amber-500 font-medium">
                            Please enter a language name when Other is selected.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Preparation Goals */}
                <div className="pt-2">
                  <h3 className="text-sm font-bold text-[#171613] dark:text-[#FFFFFF] mb-1">Preparation Goals</h3>
                  <label className="text-[10px] font-bold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block mb-2">
                    WHAT ARE YOU PREPARING FOR? (SELECT ALL THAT APPLY)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      'College / Semester Exams',
                      'CUET / CAT / Other Entrance Exams',
                      'JEE / NEET',
                      'Career & Job Skills',
                      'Personal Learning',
                      'Other'
                    ].map((goal) => {
                      const isSelected = preparationGoals.includes(goal);
                      return (
                        <button
                          key={goal}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setPreparationGoals(preparationGoals.filter(g => g !== goal));
                            } else {
                              setPreparationGoals([...preparationGoals, goal]);
                            }
                          }}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] font-semibold'
                              : 'bg-[#F0EFEC] dark:bg-[#222222] border border-[#E0D8CE] dark:border-[#333333] text-[#4A463F] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2c2c2c]'
                          }`}
                        >
                          <span>{goal}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Discovery */}
                <div className="pt-2">
                  <h3 className="text-sm font-bold text-[#171613] dark:text-[#FFFFFF] mb-1">Discovery</h3>
                  <label className="text-[10px] font-bold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block mb-2">
                    HOW YOU DISCOVERED ELITELEARNX
                  </label>
                  <div className="relative">
                    <select
                      value={discoverySource}
                      onChange={(e) => setDiscoverySource(e.target.value)}
                      className="w-full appearance-none bg-[#EDE8E1] dark:bg-[#222222] border border-[#E0D8CE] dark:border-[#333333] rounded-xl pl-4 pr-9 py-2.5 text-xs text-[#171613] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#7C4DEF]"
                    >
                      <option value="">{discoverySource ? discoverySource : 'Not specified'}</option>
                      <option value="Google Search">Google Search</option>
                      <option value="Instagram">Instagram</option>
                      <option value="YouTube">YouTube</option>
                      <option value="Friend or Classmate">Friend or Classmate</option>
                      <option value="Other">Other</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#625F58] dark:text-[#A8A29E] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Appearance / Theme Toggle */}
                <div className="pt-2 border-t border-[#E5DACE] dark:border-[#333333] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#171613] dark:text-[#FFFFFF]">Interface Theme</span>
                  <ThemeToggle variant="button" />
                </div>

                {profileMsg && (
                  <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                    profileMsg.type === 'success' 
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300' 
                      : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-500/30 text-rose-800 dark:text-rose-300'
                  }`}>
                    {profileMsg.type === 'success' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                    <span>{profileMsg.text}</span>
                  </div>
                )}

                {/* Actions Footer */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E5DACE] dark:border-[#333333]">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="py-2.5 px-7 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 active:scale-95"
                  >
                    {profileSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{profileSaving ? 'Saving Changes...' : 'Save Changes'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="py-2.5 px-6 rounded-xl bg-[#EDE8E1] hover:bg-[#E2DDD5] dark:bg-[#282622] dark:hover:bg-[#333333] text-[#4A463F] dark:text-[#FFFFFF] font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: SECURITY / PASSWORD */}
            {activeTab === 'security' && (
              <div className="space-y-6">
                <form onSubmit={handlePasswordSubmit} autoComplete="off" className="space-y-4">
                  {/* Prevent browser password managers from autofilling */}
                  <input
                    type="text"
                    name="fake_autofill_username"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="hidden"
                    style={{ display: 'none' }}
                    autoComplete="off"
                  />
                  <input
                    type="password"
                    name="fake_autofill_password"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="hidden"
                    style={{ display: 'none' }}
                    autoComplete="off"
                  />

                  <div>
                    <label className="text-[11px] font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block mb-1.5">
                      Current Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A867D] dark:text-[#A69D8D]" />
                      <input
                        type={showCurrentPassword ? 'text' : 'password'}
                        name="account_current_pwd"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        data-form-type="other"
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                        className="w-full bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E0D8CE] dark:border-[#3B372F] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#171613] dark:text-[#F4F0E8] placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A867D] hover:text-[#171613] dark:text-[#A69D8D] dark:hover:text-[#F4F0E8] cursor-pointer"
                      >
                        {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block mb-1.5">
                      New Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A867D] dark:text-[#A69D8D]" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        name="account_new_pwd"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        data-form-type="other"
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        required
                        minLength={6}
                        className="w-full bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E0D8CE] dark:border-[#3B372F] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#171613] dark:text-[#F4F0E8] placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A867D] hover:text-[#171613] dark:text-[#A69D8D] dark:hover:text-[#F4F0E8] cursor-pointer"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {newPassword.length > 0 && !validateStrongPassword(newPassword).isValid ? (
                      <p className="text-[10px] text-amber-500 mt-1">{validateStrongPassword(newPassword).error}</p>
                    ) : (
                      <p className="text-[10px] text-[#8A867D] dark:text-[#A69D8D] mt-1">{STRONG_PASSWORD_HINT}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block mb-1.5">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A867D] dark:text-[#A69D8D]" />
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        name="account_confirm_pwd"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        data-form-type="other"
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm new password"
                        required
                        className="w-full bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E0D8CE] dark:border-[#3B372F] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#171613] dark:text-[#F4F0E8] placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A867D] hover:text-[#171613] dark:text-[#A69D8D] dark:hover:text-[#F4F0E8] cursor-pointer"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {confirmPassword.length > 0 && confirmPassword !== newPassword && (
                      <p className="text-[10px] text-rose-500 mt-1">Passwords do not match.</p>
                    )}
                  </div>

                  {passwordMsg && (
                    <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                      passwordMsg.type === 'success' 
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300' 
                        : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-500/30 text-rose-800 dark:text-rose-300'
                    }`}>
                      {passwordMsg.type === 'success' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                      <span>{passwordMsg.text}</span>
                    </div>
                  )}

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={passwordSaving || (newPassword.length > 0 && !validateStrongPassword(newPassword).isValid) || (confirmPassword.length > 0 && confirmPassword !== newPassword)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-white font-semibold text-xs transition-all shadow-sm border border-[#C3B1FF]/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {passwordSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{passwordSaving ? 'Updating Password...' : 'Change Password'}</span>
                    </button>
                  </div>
                </form>

                {/* Account Deletion Section */}
                <div className="mt-8 pt-6 border-t border-rose-500/20 space-y-4">
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/30 space-y-3">
                    <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <Trash2 className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>Delete your EliteLearnX account?</span>
                    </h4>

                    <p className="text-xs text-[#171613] dark:text-[#F4F0E8] leading-relaxed">
                      Deleting your account will permanently remove your account and all your saved learning data, including notes, learning history, quizzes, mind maps, flashcards, Learning Paths, uploaded files, and profile information.
                    </p>
                    <p className="text-xs text-[#625F58] dark:text-[#B7AE9E] leading-relaxed font-medium">
                      You will not be able to recover this data later.
                    </p>

                    <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={acknowledgeDeletion}
                        onChange={(e) => setAcknowledgeDeletion(e.target.checked)}
                        className="mt-0.5 rounded border-rose-400 text-rose-600 focus:ring-rose-500 bg-[#FFFFFF] dark:bg-[#211F1B]"
                      />
                      <span className="text-[11px] text-[#625F58] dark:text-[#B7AE9E]">
                        I understand that my account and all associated data will be permanently purged and cannot be recovered.
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={!acknowledgeDeletion}
                      onClick={() => setShowDeleteModal(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Account</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Account Deletion Confirmation Modal Overlay */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FAF8F5] dark:bg-[#26241F] border border-rose-300 dark:border-rose-500/40 rounded-2xl p-6 shadow-2xl text-left space-y-4">
            <div className="flex items-center justify-between border-b border-rose-200 dark:border-rose-500/20 pb-3">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold text-[#171613] dark:text-[#F4F0E8]">Delete your account?</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteConfirmText('');
                  setDeletePassword('');
                  setDeleteError('');
                }}
                className="p-1 text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#B7AE9E] leading-relaxed">
              Are you sure you want to delete your account? Your saved learning data cannot be recovered.
            </p>

            <div className="space-y-3 pt-1">
              <div>
                <label className="text-[11px] font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block mb-1.5">
                  Confirm Password
                </label>
                <input
                  type="password"
                  name="account_del_pwd_field"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  spellCheck={false}
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your current account password"
                  className="w-full bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E0D8CE] dark:border-[#3B372F] rounded-xl px-3.5 py-2.5 text-xs text-[#171613] dark:text-[#F4F0E8] placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block mb-1.5">
                  Type <span className="text-rose-600 dark:text-rose-400 font-bold font-mono">DELETE</span> to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="Type DELETE"
                  className="w-full bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E0D8CE] dark:border-[#3B372F] rounded-xl px-3.5 py-2.5 text-xs text-[#171613] dark:text-[#F4F0E8] font-mono placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-rose-500"
                />
              </div>

              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-3 border-t border-rose-200 dark:border-rose-500/20">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteConfirmText('');
                  setDeletePassword('');
                  setDeleteError('');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#F0EFEC] dark:bg-[#211F1B] hover:bg-[#E0D8CE] dark:hover:bg-[#302D26] border border-[#E0D8CE] dark:border-[#3B372F] text-[#625F58] dark:text-[#B7AE9E] font-semibold text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirmText !== 'DELETE' || deletingAccount}
                onClick={handleConfirmDeleteAccount}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-rose-600/30"
              >
                {deletingAccount ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>{deletingAccount ? 'Processing...' : 'Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
