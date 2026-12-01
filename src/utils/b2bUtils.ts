/**
 * Returns true if a note belongs to an Institute (B2B) context rather than
 * a user's personal B2C workspace. Single source of truth used across App,
 * EliteWorkspace, and child workspace tabs to prevent B2B/B2C state bleed.
 */
export function isB2bInstituteNote(note?: any): boolean {
  if (!note) return false;
  return Boolean(
    note.isInstituteNote ||
    note.masterContentId ||
    note.instituteId ||
    note.assignmentId ||
    note.assignedByTeacher ||
    (typeof note.id === 'string' && (note.id.startsWith('mc-') || note.id.startsWith('inst-note-')))
  );
}

export function isInstituteStudentUser(user: any, note?: any): boolean {
  // If a note is provided, first check whether this is a B2C personal note or an Institute-assigned note
  if (note) {
    // If it is NOT an institute note, this is a personal B2C note!
    // B2C users must NEVER be blocked from generating notes, quizzes, flashcards, or mind maps!
    if (!isB2bInstituteNote(note)) {
      return false;
    }
  }

  // If user is explicitly teacher, admin, or super admin -> NOT a student, they have generation rights
  if (user) {
    if (
      user.roleType === 'teacher' ||
      user.roleType === 'institute_admin' ||
      user.roleType === 'super_admin' ||
      user.role === 'teacher' ||
      user.role === 'institute_admin' ||
      user.role === 'admin' ||
      user.role === 'super_admin' ||
      user.instituteRole === 'teacher' ||
      user.instituteRole === 'admin' ||
      user.instituteRole === 'institute_admin' ||
      user.instituteRole === 'super_admin'
    ) {
      return false;
    }
  }

  // If this IS an institute note and user is not a teacher/admin -> institute student restriction applies
  if (note) {
    return true;
  }

  // If note is not passed, check if the user is in individual B2C mode
  if (user?.affiliation === 'B2C' && !user?.isInstituteMember) {
    return false;
  }

  // Check localStorage for explicit B2B portal mode
  if (typeof window !== 'undefined') {
    const portalMode = localStorage.getItem('elite_portal_mode');
    if (portalMode !== 'b2b') {
      return false;
    }

    try {
      const storedMember = localStorage.getItem('elite_institute_member');
      if (storedMember) {
        const parsed = JSON.parse(storedMember);
        if (parsed?.role === 'institute_student' && (!user?.id || !parsed?.userId || parsed.userId === user.id)) {
          return true;
        }
      }
    } catch (_) {}
  }

  if (!user) return false;

  // Check if user object has institute student flags
  const isB2bStudent = Boolean(
    user.isInstituteMember ||
    user.instituteId ||
    user.instituteRole === 'institute_student' ||
    user.roleType === 'institute_student'
  );

  return isB2bStudent;
}
