import React, { useState } from 'react';
import ThemeToggle from './ThemeToggle';
import { ArrowLeft, User as UserIcon, Lock, Check, AlertCircle, Shield, Mail, Sparkles, Tag } from 'lucide-react';
import { User } from '../types';
import { validateStrongPassword, STRONG_PASSWORD_HINT } from '../utils/validation';

interface ProfilePageProps {
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  onBack: () => void;
  onLogout?: (notice?: string) => void;
}

export default function ProfilePage({ user, onUpdateUser, onBack, onLogout }: ProfilePageProps) {
  const [name, setName] = useState(user?.name || '');
  const [userType, setUserType] = useState(user?.userType || '');
  const [studyField, setStudyField] = useState(user?.studyField || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || 'English');
  const [customLanguage, setCustomLanguage] = useState(user?.customLanguage || '');
  const [preparationGoals, setPreparationGoals] = useState<string[]>(user?.preparationGoals || []);
  const [discoverySource, setDiscoverySource] = useState(user?.discoverySource || '');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Keep state in sync if user prop updates
  React.useEffect(() => {
    if (user) {
      setName(user.name || '');
      setUserType(user.userType || '');
      setStudyField(user.studyField || '');
      setPreferredLanguage(user.preferredLanguage || 'English');
      setCustomLanguage(user.customLanguage || '');
      setPreparationGoals(user.preparationGoals || []);
      setDiscoverySource(user.discoverySource || '');
    }
  }, [user]);

  // Password update form states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preferredLanguage === 'Other' && !customLanguage.trim()) {
      setProfileError('Please enter a language name when Other is selected.');
      return;
    }
    setProfileMsg('');
    setProfileError('');
    setSavingProfile(true);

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
          email: user.email,
          userType,
          studyField,
          preferredLanguage,
          customLanguage,
          preparationGoals,
          discoverySource
        })
      });
      const data = await res.json();
      if (res.ok) {
        setProfileMsg('✓ Profile & learning preferences updated successfully.');
        if (data.user) {
          onUpdateUser(data.user);
        } else {
          onUpdateUser({ 
            ...user, 
            name,
            userType,
            studyField,
            preferredLanguage,
            customLanguage,
            preparationGoals,
            discoverySource
          });
        }
      } else {
        setProfileError(data.error || 'Failed to update profile.');
      }
    } catch (err: any) {
      setProfileError(err.message || 'Server connection issue.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg('');
    setPasswordError('');

    const passCheck = validateStrongPassword(newPassword);
    if (!passCheck.isValid) {
      setPasswordError(passCheck.error || 'Password must meet security requirements.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ current: currentPassword, next: newPassword, confirm: confirmPassword })
      });
      const data = await res.json();
      if (res.ok) {
        setPasswordMsg('✓ Passcode updated successfully! Logging out for security...');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          if (onLogout) {
            onLogout('Password changed successfully. Please sign in with your new password.');
          } else {
            localStorage.removeItem('token');
            window.location.reload();
          }
        }, 1200);
      } else {
        setPasswordError(data.error || 'Failed to update passcode.');
      }
    } catch (err: any) {
      setPasswordError(err.message || 'Server connection issue.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#171613] text-[#F4F0E8] py-8 px-4 sm:px-6 lg:px-8 animate-fade-in text-left">
      <div className="max-w-2xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-[#3B372F]">
          <button
            onClick={onBack}
            className="p-2 rounded-xl text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#26241F] transition-colors cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F4F0E8] font-sans">
              Profile & Account Settings
            </h1>
            <p className="text-xs text-[#B7AE9E] mt-0.5">
              Manage your personal credentials and login credentials
            </p>
          </div>
        </div>

        {/* Profile Card */}
        <div className="p-6 rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.06)] space-y-5">
          <div className="flex items-center gap-3 pb-2 border-b border-[#3B372F]">
            <div className="h-10 w-10 rounded-xl bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#F4F0E8]">Personal Information</h2>
              <p className="text-xs text-[#B7AE9E]">Account identity registered on EliteLearnX</p>
            </div>
          </div>

          <form onSubmit={handleUpdateProfile} className="space-y-5 text-xs">
            <div>
              <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#7C4DEF]"
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">Email Address</label>
              <div className="relative">
                <input
                  type="email"
                  value={user.email}
                  disabled
                  className="w-full bg-[#211F1B] border border-[#3B372F] text-[#A69D8D] rounded-xl px-3.5 py-2.5 text-xs cursor-not-allowed"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#3B372F]">
              <h3 className="text-xs font-bold text-[#F4F0E8] flex items-center gap-1.5 mb-3">
                <Sparkles className="w-3.5 h-3.5 text-[#7C4DEF]" />
                <span>Learning Background & Preferences</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">
                    Role / Education Level
                  </label>
                  <select
                    value={userType}
                    onChange={(e) => setUserType(e.target.value)}
                    className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#7C4DEF]"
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
                </div>

                <div>
                  <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">
                    Primary Study Field
                  </label>
                  <select
                    value={studyField}
                    onChange={(e) => setStudyField(e.target.value)}
                    className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#7C4DEF]"
                  >
                    <option value="">{studyField ? studyField : 'Select your study field'}</option>
                    <option value="Business & Finance">Business & Finance</option>
                    <option value="Computer Science & Technology">Computer Science & Technology</option>
                    <option value="Science & Mathematics">Science & Mathematics</option>
                    <option value="Arts & Humanities">Arts & Humanities</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {/* Default Explanation Language */}
              <div className="mb-3">
                <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1.5">
                  Default Explanation Language
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                        className={`py-2 px-3 rounded-xl border text-xs font-semibold text-center transition-all cursor-pointer ${
                          isSel
                            ? 'bg-[#302D26] border-[#7C4DEF] text-[#F4F0E8] shadow-sm ring-1 ring-[#7C4DEF]'
                            : 'bg-[#211F1B] border-[#3B372F] text-[#B7AE9E] hover:text-[#F4F0E8] hover:border-[#524C41]'
                        }`}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>

                {preferredLanguage === 'Other' && (
                  <div className="mt-2 space-y-1.5">
                    <input
                      type="text"
                      value={customLanguage}
                      onChange={(e) => setCustomLanguage(e.target.value)}
                      placeholder="Enter custom language (e.g. Spanish, Tamil, French)"
                      className="w-full bg-[#211F1B] border border-[#7C4DEF]/60 rounded-xl px-3.5 py-2 text-xs text-[#F4F0E8] placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
                    />
                    {(!customLanguage || customLanguage.trim().length === 0) && (
                      <p className="text-[11px] text-amber-400 font-medium">
                        Please enter a language name when Other is selected.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Preparation Goals */}
              <div className="mb-3">
                <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1.5">
                  What are you preparing for? (Select all that apply)
                </label>
                <div className="flex flex-wrap gap-1.5">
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
                        className={`px-3 py-1.5 rounded-full border text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-[#302D26] border-[#7C4DEF] text-[#F4F0E8] ring-1 ring-[#7C4DEF]'
                            : 'bg-[#211F1B] border-[#3B372F] text-[#B7AE9E] hover:text-[#F4F0E8] hover:border-[#524C41]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 text-[#7C4DEF]" />}
                        <span>{goal}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Discovery Source */}
              <div className="mb-1">
                <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">
                  How you discovered EliteLearnX
                </label>
                <select
                  value={discoverySource}
                  onChange={(e) => setDiscoverySource(e.target.value)}
                  className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#7C4DEF]"
                >
                  <option value="">{discoverySource ? discoverySource : 'Not specified'}</option>
                  <option value="Google Search">Google Search</option>
                  <option value="Instagram">Instagram</option>
                  <option value="YouTube">YouTube</option>
                  <option value="Friend or Classmate">Friend or Classmate</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            {/* Theme Preference */}
            <div className="pt-3 border-t border-[#3B372F] space-y-2">
              <label className="text-[11px] font-mono text-[#B7AE9E] block">
                Appearance & Theme
              </label>
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#211F1B] border border-[#3B372F]">
                <span className="text-xs font-semibold text-[#F4F0E8]">Active Mode</span>
                <ThemeToggle variant="button" />
              </div>
            </div>

            {profileMsg && <p className="text-xs text-emerald-400">{profileMsg}</p>}
            {profileError && <p className="text-xs text-red-400">{profileError}</p>}

            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-xs font-semibold text-white shadow-sm border border-[#C3B1FF]/30 cursor-pointer transition-colors"
            >
              {savingProfile ? 'Saving...' : 'Save Profile & Preferences'}
            </button>
          </form>
        </div>

        {/* Change Password Card */}
        <div className="p-6 rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.06)] space-y-5">
          <div className="flex items-center gap-3 pb-2 border-b border-[#3B372F]">
            <div className="h-10 w-10 rounded-xl bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#F4F0E8]">Security & Passcode</h2>
              <p className="text-xs text-[#B7AE9E]">Update your access authentication password</p>
            </div>
          </div>

          <form onSubmit={handleUpdatePassword} autoComplete="off" className="space-y-4 text-xs">
            {/* Prevent aggressive browser password managers from autofilling existing credentials */}
            <input
              type="text"
              name="fake_profile_user"
              tabIndex={-1}
              aria-hidden="true"
              className="hidden"
              style={{ display: 'none' }}
              autoComplete="off"
            />
            <input
              type="password"
              name="fake_profile_pass"
              tabIndex={-1}
              aria-hidden="true"
              className="hidden"
              style={{ display: 'none' }}
              autoComplete="off"
            />

            <div>
              <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">Current Password</label>
              <input
                type="password"
                name="profile_page_curr_pwd"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#7C4DEF]"
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">New Password (6+ characters)</label>
              <input
                type="password"
                name="profile_page_next_pwd"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#7C4DEF]"
                required
                minLength={8}
                placeholder="Min 8 chars, 1 uppercase, 1 digit, 1 special char"
              />
              <p className="text-[10px] text-[#B7AE9E] font-mono mt-1">{STRONG_PASSWORD_HINT}</p>
            </div>

            <div>
              <label className="text-[11px] font-mono text-[#B7AE9E] block mb-1">Confirm New Password</label>
              <input
                type="password"
                name="profile_page_confirm_pwd"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full bg-[#211F1B] border border-[#3B372F] text-[#F4F0E8] rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#7C4DEF]"
                required
              />
            </div>

            {passwordMsg && <p className="text-xs text-emerald-400">{passwordMsg}</p>}
            {passwordError && <p className="text-xs text-red-400">{passwordError}</p>}

            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-xs font-semibold text-white shadow-sm border border-[#C3B1FF]/30 cursor-pointer transition-colors"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>

      </div>
    </div>
  );
}
