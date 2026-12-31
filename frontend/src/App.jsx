
import { useState, useEffect, useMemo } from 'react';
import { supabase, supabaseConfigError } from './supabaseClient';
import { jsPDF } from 'jspdf';
import Analytics from './Analytics';
import './App.css';

// Backend URL: uses VITE_API_URL when configured; otherwise uses the same host
// as the page so opening the app from a phone on the same Wi-Fi works too.
const isLanHost = (hostname) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|[a-z0-9-]+\.local$)/i.test(
    hostname
  );

const getApiBaseUrl = () => {
  const hostname = window.location.hostname;
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1';

  const configured = import.meta.env.VITE_API_URL?.trim();

  if (configured) {
    const cleanConfigured = configured.replace(/\/+$/, '');
    const pointsToLocalhost =
      /^https?:\/\/(localhost|127\.0\.0\.1|\[?::1\]?)(?::|\/|$)/i.test(
        cleanConfigured
      );

    // A deployed or LAN-opened app cannot use a localhost backend URL.
    if (isLocal || !pointsToLocalhost) {
      return cleanConfigured;
    }
  }

  if (isLocal) {
    return 'http://localhost:5003';
  }

  // For LAN access (e.g. phone on same Wi-Fi), assume backend runs on same host.
  if (isLanHost(hostname)) {
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${hostname.includes(':') ? `[${hostname}]` : hostname}:5003`;
  }

  // Public deployed frontend (e.g. Vercel) needs an explicit backend URL.
  return '';
};

const API_BASE_URL = getApiBaseUrl();
const API_CONFIG_ERROR = API_BASE_URL
  ? null
  : 'Backend URL is not configured. Set VITE_API_URL to your deployed backend URL (HTTPS) in Vercel environment variables and redeploy.';

// Turn an AI explanation into a clean list of change bullets
const parseChangeList = (text) =>
  String(text || '')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim()
    )
    .filter(Boolean)
    .filter((line) => !/^#*\s*(Refactored Code|Changes Made)\s*:?$/i.test(line));

function App() {
  if (supabaseConfigError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-slate-800">
        <div className="max-w-lg rounded-2xl border border-amber-200 bg-white p-7 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Setup required
          </h1>
          <p className="mt-3 text-sm leading-7 text-slate-600">
            {supabaseConfigError}
          </p>
          <p className="mt-3 text-xs text-slate-400">
            Vite only reads variables starting with <code>VITE_</code> at build
            time, so a redeploy is required after changing them.
          </p>
        </div>
      </div>
    );
  }

  const [darkMode, setDarkMode] = useState(false);
  const [activeNav, setActiveNav] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Authentication
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Password recovery
  const [isRecovery, setIsRecovery] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Dashboard
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [reviewResult, setReviewResult] = useState(null);
  const [fileName, setFileName] = useState('');
  const [copied, setCopied] = useState(false);
  // AI Refactoring
const [refactoring, setRefactoring] = useState(false);
const [refactorResult, setRefactorResult] = useState(null);
const [refactorCopied, setRefactorCopied] = useState(false);

  // Review history
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyLanguage, setHistoryLanguage] = useState('all');
  const [historySort, setHistorySort] = useState('newest');

  // Profile management
  const [showProfile, setShowProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileMessage, setProfileMessage] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);

  // Check login session
  useEffect(() => {
    let mounted = true;

    const checkSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (mounted) setUser(data.session?.user ?? null);
      } catch (error) {
        console.error('Session error:', error);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      setUser(session?.user ?? null);

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
        setAuthMessage('Enter your new password below.');
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Save user profile in Supabase
  useEffect(() => {
    if (!user || isRecovery) return;

    const saveProfile = async () => {
      const name =
        user.user_metadata?.full_name ||
        user.email?.split('@')[0] ||
        'User';

      setProfileName(name);

      const { error } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email,
            full_name: name,
          },
          { onConflict: 'id' }
        );

      if (error) console.error('Profile save error:', error.message);
    };

    saveProfile();
  }, [user, isRecovery]);

  // Load review history
  const loadReviewHistory = async () => {
    if (!user) return;

    setHistoryLoading(true);

    try {
      const { data, error } = await supabase
        .from('reviews')
        .select(`
          id,
          project_id,
          review_type,
          overall_score,
          summary,
          created_at,
          original_code,
          file_name,
          result
        `)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const savedReviews = (data || []).map((review) => {
        const reviewData = review.result || {};

        return {
          id: review.id,
          date: new Date(review.created_at).toLocaleString(),
          createdAt: review.created_at,
          originalCode: review.original_code || '',
          fileName: review.file_name || 'Pasted code',
          result: {
            ...reviewData,
            language: reviewData.language || review.review_type || 'javascript',
            qualityScore: reviewData.qualityScore ?? review.overall_score ?? 0,
            aiReview: reviewData.aiReview || review.summary || '',
            issues: Array.isArray(reviewData.issues) ? reviewData.issues : [],
            suggestions: Array.isArray(reviewData.suggestions) ? reviewData.suggestions : [],
            logicalRisks: Array.isArray(reviewData.logicalRisks) ? reviewData.logicalRisks : [],
          },
        };
      });

      setHistory(savedReviews);
    } catch (error) {
      console.error('History loading error:', error);
      setMessage('Unable to load review history: ' + error.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (user && !isRecovery) {
      loadReviewHistory();
    } else {
      setHistory([]);
    }
  }, [user, isRecovery]);

  // Search, filter and sort history
  const filteredHistory = useMemo(() => {
    let filtered = [...history];

    const search = historySearch.trim().toLowerCase();

    if (search) {
      filtered = filtered.filter((entry) =>
        entry.fileName.toLowerCase().includes(search)
      );
    }

    if (historyLanguage !== 'all') {
      filtered = filtered.filter(
        (entry) => entry.result.language?.toLowerCase() === historyLanguage
      );
    }

    filtered.sort((a, b) => {
      if (historySort === 'oldest') {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }

      if (historySort === 'score-high') {
        return b.result.qualityScore - a.result.qualityScore;
      }

      if (historySort === 'score-low') {
        return a.result.qualityScore - b.result.qualityScore;
      }

      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return filtered;
  }, [history, historySearch, historyLanguage, historySort]);

  // Update profile name
  const handleSaveProfile = async (event) => {
    event.preventDefault();

    if (!profileName.trim()) {
      setProfileMessage('Please enter your name.');
      return;
    }

    setProfileBusy(true);
    setProfileMessage('');

    try {
      const updatedName = profileName.trim();

      const { error: authError } = await supabase.auth.updateUser({
        data: { full_name: updatedName },
      });

      if (authError) throw authError;

      const { error: profileError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email,
            full_name: updatedName,
          },
          { onConflict: 'id' }
        );

      if (profileError) throw profileError;

      setProfileMessage('Profile updated successfully!');
      setTimeout(() => {
        setShowProfile(false);
        setProfileMessage('');
      }, 1200);
    } catch (error) {
      console.error('Profile update error:', error);
      setProfileMessage(error.message || 'Unable to update profile.');
    } finally {
      setProfileBusy(false);
    }
  };

  // Signup
  const handleSignup = async (event) => {
    event.preventDefault();

    if (!authName.trim() || !authEmail.trim() || !authPassword) {
      setAuthMessage('Please fill in all fields.');
      return;
    }

    if (authPassword.length < 6) {
      setAuthMessage('Password must contain at least 6 characters.');
      return;
    }

    setAuthBusy(true);
    setAuthMessage('');

    try {
      const { data, error } = await supabase.auth.signUp({
        email: authEmail.trim(),
        password: authPassword,
        options: {
          data: { full_name: authName.trim() },
        },
      });

      if (error) throw error;

      // Supabase returns an empty identities array when the email is already registered
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setAuthMessage(
          'An account with this email already exists. Please log in instead.'
        );
        return;
      }

      if (data.session) {
        // Save the profile right away so it exists in the database
        const fullName = authName.trim();
        const { error: profileError } = await supabase
          .from('profiles')
          .upsert(
            {
              id: data.user.id,
              email: data.user.email,
              full_name: fullName,
            },
            { onConflict: 'id' }
          );

        if (profileError) {
          console.error('Profile save error:', profileError.message);
        }

        setProfileName(fullName);
        setAuthMessage('Account created successfully!');
      } else {
        setAuthMessage(
          'Account created! Please check your email to confirm your account, then log in. If the email does not arrive, confirm that "Confirm email" is turned off in Supabase Authentication settings or configure custom SMTP.'
        );
        setAuthMode('login');
        setAuthPassword('');
      }
    } catch (error) {
      setAuthMessage(error.message || 'Signup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Login
  const handleLogin = async (event) => {
    event.preventDefault();

    if (!authEmail.trim() || !authPassword) {
      setAuthMessage('Please enter your email and password.');
      return;
    }

    setAuthBusy(true);
    setAuthMessage('');

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword,
      });

      if (error) throw error;

      setAuthMessage('Login successful!');
      setAuthPassword('');
    } catch (error) {
      const message = error.message || 'Login failed.';
      setAuthMessage(
        /email not confirmed/i.test(message)
          ? 'Your email is not confirmed yet. Please confirm your email first, then log in.'
          : message
      );
    } finally {
      setAuthBusy(false);
    }
  };

  // Forgot password
  const handleForgotPassword = async () => {
    if (!authEmail.trim()) {
      setAuthMessage('Enter your email address first.');
      return;
    }

    setAuthBusy(true);
    setAuthMessage('');

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        authEmail.trim(),
        { redirectTo: window.location.origin }
      );

      if (error) throw error;

      setAuthMessage(
        'Password reset email sent. Check your inbox and spam folder.'
      );
    } catch (error) {
      setAuthMessage(error.message || 'Unable to send reset email.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Update password
  const handleUpdatePassword = async (event) => {
    event.preventDefault();

    if (!newPassword || !confirmPassword) {
      setAuthMessage('Please fill in both password fields.');
      return;
    }

    if (newPassword.length < 6) {
      setAuthMessage('Password must contain at least 6 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setAuthMessage('Passwords do not match.');
      return;
    }

    setAuthBusy(true);
    setAuthMessage('');

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      await supabase.auth.signOut();

      setIsRecovery(false);
      setNewPassword('');
      setConfirmPassword('');
      setAuthPassword('');
      setAuthMode('login');
      setAuthMessage(
        'Password updated successfully! Please log in using your new password.'
      );
    } catch (error) {
      setAuthMessage(
        error.message || 'Unable to update password. Please try again.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  // Logout
  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setAuthMessage(error.message);
      return;
    }

    setCode('');
    setReviewResult(null);
    setRefactorResult(null);
    setRefactorCopied(false);
    setFileName('');
    setMessage('');
    setAuthEmail('');
    setAuthPassword('');
    setAuthMessage('');
    setHistory([]);
    setShowProfile(false);
  };

  // Upload JavaScript file
  const handleFileUpload = (event) => {
    const file = event.target.files[0];

    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.js')) {
      setMessage('Please upload a JavaScript (.js) file.');
      event.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage('File size must be less than 5 MB.');
      event.target.value = '';
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setCode(reader.result);
      setFileName(file.name);
      setLanguage('javascript');
      setMessage('File uploaded successfully!');
      setReviewResult(null);
      setRefactorResult(null);
      setRefactorCopied(false);
    };

    reader.onerror = () => {
      setMessage('Unable to read this file. Please try again.');
    };

    reader.readAsText(file);
    event.target.value = '';
  };

  // Save review to Supabase
  const saveReviewToDatabase = async (reviewData, originalCode) => {
    if (!user) throw new Error('Please log in before saving a review.');

    const currentFileName = fileName || 'Pasted code';

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .insert({
        user_id: user.id,
        project_name: currentFileName,
      })
      .select()
      .single();

    if (projectError) throw projectError;

    const { data: review, error: reviewError } = await supabase
      .from('reviews')
      .insert({
        project_id: project.id,
        user_id: user.id,
        review_type: reviewData.language,
        overall_score: reviewData.qualityScore,
        summary: reviewData.aiReview,
        original_code: originalCode,
        file_name: currentFileName,
        result: reviewData,
      })
      .select()
      .single();

    if (reviewError) throw reviewError;

    if (reviewData.issues.length > 0) {
      const findings = reviewData.issues.map((issue) => ({
        review_id: review.id,
        severity: issue.severity || 'Warning',
        issue: issue.rule || 'General',
        explanation: issue.message || 'No description available',
        suggested_fix: '',
        file_name: currentFileName,
        line_number: issue.line ?? 0,
      }));

      const { error: findingsError } = await supabase
        .from('review_findings')
        .insert(findings);

      if (findingsError) {
        console.error('Findings save error:', findingsError.message);
      }
    }

    return review;
  };

  // AI-powered code refactoring
  const handleRefactor = async () => {
    if (!code.trim()) {
      setMessage('Please enter your JavaScript code first.');
      return;
    }

    if (language !== 'javascript') {
      setMessage('AI Refactoring currently supports JavaScript only.');
      return;
    }

    if (!API_BASE_URL) {
      setMessage(API_CONFIG_ERROR);
      return;
    }

    setRefactoring(true);
    setRefactorResult(null);
    setRefactorCopied(false);
    setMessage('AI is refactoring your code. Please wait...');

    try {
      const response = await fetch(`${API_BASE_URL}/api/refactor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, language }),
      });

      const rawText = await response.text();
      let result;

      try {
        result = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          `Unable to reach the AI refactoring service at ${API_BASE_URL}. Make sure the backend is running and reachable from this device.`
        );
      }

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || result.error || 'AI refactoring failed.'
        );
      }

      if (!result.refactoredCode) {
        throw new Error('The AI did not return refactored code.');
      }

      const changes =
        Array.isArray(result.changes) && result.changes.length
          ? result.changes
          : parseChangeList(result.explanation);

      setRefactorResult({
        originalCode: result.originalCode || code,
        refactoredCode: result.refactoredCode,
        explanation: result.explanation || '',
        changes: changes.length
          ? changes
          : ['Refactored the code while preserving its original functionality.'],
      });
      setMessage('AI refactoring completed successfully!');
    } catch (error) {
      console.error('Refactoring error:', error);
      const isNetworkError =
        error instanceof TypeError ||
        /failed to fetch|networkerror|load failed/i.test(error?.message || '');
      setMessage(
        isNetworkError
          ? `Cannot connect to the backend (${API_BASE_URL}). On mobile, "localhost" points to the phone itself. Use your laptop's Wi-Fi IP (same network) or set VITE_API_URL to a publicly reachable HTTPS backend URL, then rebuild/restart the frontend.`
          : error.message || 'Unable to refactor code.'
      );
    } finally {
      setRefactoring(false);
    }
  };

  // Copy refactored code
  const handleCopyRefactoredCode = async () => {
    if (!refactorResult?.refactoredCode) return;

    try {
      await navigator.clipboard.writeText(refactorResult.refactoredCode);
      setRefactorCopied(true);
      setTimeout(() => setRefactorCopied(false), 2000);
    } catch {
      setMessage('Unable to copy refactored code.');
    }
  };

  // Download refactored code
  const handleDownloadRefactoredCode = () => {
    if (!refactorResult?.refactoredCode) return;

    const blob = new Blob([refactorResult.refactoredCode], {
      type: 'text/javascript;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = fileName
      ? fileName.replace(/\.js$/i, '_refactored.js')
      : 'refactored_code.js';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setMessage('Refactored code downloaded successfully!');
  };

  // Run code review
  const handleReview = async () => {
    if (!code.trim()) {
      setMessage('Please paste your code or upload a file first!');
      setReviewResult(null);
      return;
    }

    if (!API_BASE_URL) {
      setMessage(API_CONFIG_ERROR);
      setReviewResult(null);
      return;
    }

    setLoading(true);
    setMessage('Analysing your code...');
    setReviewResult(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, language }),
      });

      const rawText = await response.text();
      let result;

      try {
        result = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          `Backend did not return valid JSON. Check that VITE_API_URL points to the backend (${API_BASE_URL}).`
        );
      }

      if (!response.ok) {
        throw new Error(result.message || 'Code analysis failed.');
      }

      const suggestions = Array.isArray(result.suggestions)
        ? result.suggestions
        : [];

      const reviewData = {
        language: result.language || language,
        linesOfCode: result.linesOfCode ?? code.split('\n').length,
        totalIssues: result.totalIssues ?? suggestions.length,
        issues: suggestions,
        functions: result.complexity?.functions ?? 0,
        variables: result.complexity?.variables ?? 0,
        cyclomaticComplexity:
          result.complexity?.cyclomaticComplexity ?? 1,
        qualityScore: result.qualityScore ?? 0,
        improvedCode: result.improvedCode ?? code,
        fixesApplied: result.fixesApplied ?? false,
        suggestions,
        logicalRisks: Array.isArray(result.logicalRisks)
          ? result.logicalRisks
          : [],
        aiReview: result.aiReview || 'AI review is currently unavailable.',
      };

      setReviewResult(reviewData);

      await saveReviewToDatabase(reviewData, code);
      await loadReviewHistory();

      setMessage(
        result.message || 'Code analysis completed and saved successfully!'
      );
    } catch (error) {
      console.error('Review error:', error);
      const isNetworkError =
        error instanceof TypeError ||
        /failed to fetch|networkerror|load failed/i.test(error?.message || '');
      setMessage(
        isNetworkError
          ? `Cannot connect to the backend (${API_BASE_URL}). On mobile, "localhost" points to the phone itself. Use your laptop's Wi-Fi IP (same network) or set VITE_API_URL to a publicly reachable HTTPS backend URL, then rebuild/restart the frontend.`
          : error.message || 'Could not connect to the backend.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Copy improved code
  const handleCopyImprovedCode = async () => {
    try {
      await navigator.clipboard.writeText(reviewResult.improvedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage('Unable to copy code. Please select and copy it manually.');
    }
  };

  // Download improved code
  const handleDownloadImprovedCode = () => {
    try {
      const blob = new Blob([reviewResult.improvedCode], {
        type: 'text/javascript;charset=utf-8',
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      const downloadName = fileName
        ? fileName.replace(/\.js$/i, '_improved.js')
        : 'improved_code.js';

      link.href = url;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setMessage('Improved JavaScript file downloaded successfully!');
    } catch (error) {
      console.error('Download error:', error);
      setMessage('Unable to download the improved code.');
    }
  };

  // Download PDF report
  const handleDownloadPDF = () => {
    if (!reviewResult) {
      setMessage('Please complete a code review first.');
      return;
    }

    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - margin * 2;
      let y = 20;

      const addText = (value, options = {}) => {
        const { size = 10, bold = false, gap = 5 } = options;

        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(size);

        const lines = doc.splitTextToSize(
          String(value ?? 'Not available'),
          contentWidth
        );

        const lineHeight = size * 0.45;
        const requiredHeight = lines.length * lineHeight + gap;

        if (y + requiredHeight > pageHeight - margin) {
          doc.addPage();
          y = 20;
        }

        doc.text(lines, margin, y);
        y += requiredHeight;
      };

      const addHeading = (heading) => {
        y += 3;
        addText(heading, { size: 14, bold: true, gap: 7 });
      };

      const addCode = (heading, sourceCode) => {
        addHeading(heading);
        doc.setFont('courier', 'normal');
        doc.setFontSize(8);

        const codeLines = doc.splitTextToSize(
          String(sourceCode || 'No code available.'),
          contentWidth - 8
        );

        for (const line of codeLines) {
          if (y + 4 > pageHeight - margin) {
            doc.addPage();
            y = 20;
          }

          doc.text(line, margin + 4, y);
          y += 4;
        }

        y += 5;
      };

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.text('AI Code Review Report', margin, y);
      y += 12;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
      y += 10;

      addHeading('Review Summary');
      addText(`File Name: ${fileName || 'Pasted code'}`);
      addText(`Programming Language: ${reviewResult.language}`);
      addText(`Lines of Code: ${reviewResult.linesOfCode}`);
      addText(`Total Issues: ${reviewResult.totalIssues}`);
      addText(`Code Quality Score: ${reviewResult.qualityScore}%`);

      addHeading('Code Complexity Analysis');
      addText(`Functions: ${reviewResult.functions}`);
      addText(`Variables: ${reviewResult.variables}`);
      addText(
        `Cyclomatic Complexity: ${reviewResult.cyclomaticComplexity}`
      );

      addHeading('Detected Issues');

      if (reviewResult.issues.length === 0) {
        addText('No issues detected.');
      } else {
        reviewResult.issues.forEach((issue, index) => {
          addText(
            `${index + 1}. ${issue.severity || 'Warning'}: ${issue.message || 'No description'}`
          );
          addText(`Rule: ${issue.rule || 'General'}`);
          addText(`Line: ${issue.line ?? 0}`, { gap: 7 });
        });
      }

      addHeading('Suggested Fixes');

      if (reviewResult.suggestions.length === 0) {
        addText('No suggestions available.');
      } else {
        reviewResult.suggestions.forEach((item, index) => {
          addText(`${index + 1}. ${item.rule || 'General'}`);
          addText(`Line: ${item.line ?? 0}`);
          addText(item.message || 'No description available.', { gap: 7 });
        });
      }

      addHeading('Logical Risks');

      if (reviewResult.logicalRisks.length === 0) {
        addText('No logical risks detected by the additional checks.');
      } else {
        reviewResult.logicalRisks.forEach((risk, index) =>
          addText(`${index + 1}. ${risk}`)
        );
      }

      addHeading('AI Code Review');
      addText(reviewResult.aiReview || 'AI review unavailable.');

      addCode('Original Code', code);
      addCode('Improved Code', reviewResult.improvedCode);

      const pageCount = doc.internal.getNumberOfPages();

      for (let page = 1; page <= pageCount; page++) {
        doc.setPage(page);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(
          `AI Code Review Assistant | Page ${page} of ${pageCount}`,
          pageWidth / 2,
          pageHeight - 8,
          { align: 'center' }
        );
      }

      const downloadName = fileName
        ? fileName.replace(/\.js$/i, '_review_report.pdf')
        : 'code_review_report.pdf';

      doc.save(downloadName);
      setMessage('PDF review report downloaded successfully!');
    } catch (error) {
      console.error('PDF generation error:', error);
      setMessage('Unable to generate PDF report. Please try again.');
    }
  };

  // Open previous review
  const handleViewHistory = (entry) => {
    setCode(entry.originalCode);
    setLanguage(entry.result.language || 'javascript');
    setFileName(
      entry.fileName === 'Pasted code' ? '' : entry.fileName
    );
    setReviewResult(entry.result);
    setRefactorResult(null);
    setRefactorCopied(false);
    setMessage('Previous review opened successfully!');
    setCopied(false);

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Delete previous review
  const handleDeleteHistory = async (id) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this review?'
    );

    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('reviews')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);

      if (error) throw error;

      setHistory((previousHistory) =>
        previousHistory.filter((entry) => entry.id !== id)
      );

      setMessage('Review deleted successfully.');
    } catch (error) {
      console.error('Delete error:', error);
      setMessage('Unable to delete review: ' + error.message);
    }
  };

  // Loading screen
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
          <h2 className="text-lg font-semibold text-slate-700">
            Loading CodeReview AI...
          </h2>
        </div>
      </div>
    );
  }

  // Password recovery screen
  if (isRecovery) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-5 py-10">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl sm:p-10">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-2xl font-bold text-white">
              CR
            </div>
            <h1 className="text-2xl font-bold text-slate-900">
              CodeReview AI
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Reset your password securely
            </p>
          </div>

          <h2 className="mb-2 text-xl font-bold text-slate-900">
            Reset Your Password
          </h2>
          <p className="mb-6 text-sm text-slate-500">
            Enter and confirm your new password below.
          </p>

          <form onSubmit={handleUpdatePassword} className="space-y-5">
            <div>
              <label htmlFor="newPassword" className="mb-2 block text-sm font-semibold text-slate-700">
                New Password
              </label>
              <input
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter your new password"
                minLength={6}
                required
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label htmlFor="confirmPassword" className="mb-2 block text-sm font-semibold text-slate-700">
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your new password"
                minLength={6}
                required
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              />
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-xl bg-indigo-600 px-5 py-3.5 font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {authBusy ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          {authMessage && (
            <p className="mt-5 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-700">
              {authMessage}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Login and signup screens
  if (!user) {
    return (
      <div className="flex min-h-screen bg-slate-950">
        <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-700 via-indigo-900 to-slate-950 p-12 text-white lg:flex">
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-purple-400 opacity-20 blur-3xl" />
          <div className="absolute -bottom-24 -left-20 h-96 w-96 rounded-full bg-blue-400 opacity-20 blur-3xl" />

          <div className="relative z-10 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 text-lg font-bold backdrop-blur">
              CR
            </div>
            <span className="text-xl font-bold">CodeReview AI</span>
          </div>

          <div className="relative z-10 max-w-xl">
            <p className="mb-5 text-sm font-semibold uppercase tracking-[0.25em] text-indigo-200">
              Intelligent code analysis
            </p>
            <h1 className="text-5xl font-bold leading-tight">
              Write better code.
              <span className="block text-indigo-300">
                Build with confidence.
              </span>
            </h1>
            <p className="mt-6 max-w-md text-lg leading-8 text-indigo-100">
              Review your code, detect potential issues and discover
              improvements with your AI-powered coding assistant.
            </p>

            <div className="mt-10 grid grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur">
                <p className="text-2xl font-bold">AI</p>
                <p className="mt-1 text-sm text-indigo-100">
                  Code explanations
                </p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur">
                <p className="text-2xl font-bold">24/7</p>
                <p className="mt-1 text-sm text-indigo-100">
                  Review assistance
                </p>
              </div>
            </div>
          </div>

          <p className="relative z-10 text-sm text-indigo-200">
            © 2026 CodeReview AI. Built for better software.
          </p>
        </div>

        <div className="flex flex-1 items-center justify-center bg-slate-50 px-5 py-12">
          <div className="w-full max-w-md">
            <div className="mb-8 text-center lg:text-left">
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white shadow-lg shadow-indigo-200 lg:mx-0">
                CR
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                {authMode === 'signup' ? 'Create your account' : 'Welcome back'}
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                {authMode === 'signup'
                  ? 'Sign up to start reviewing your code.'
                  : 'Log in to access your AI Code Review dashboard.'}
              </p>
            </div>

            <form
              onSubmit={authMode === 'signup' ? handleSignup : handleLogin}
              className="space-y-5"
            >
              {authMode === 'signup' && (
                <div>
                  <label htmlFor="authName" className="mb-2 block text-sm font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="authName"
                    type="text"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Enter your full name"
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  />
                </div>
              )}

              <div>
                <label htmlFor="authEmail" className="mb-2 block text-sm font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  id="authEmail"
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Enter your email"
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                />
              </div>

              <div>
                <label htmlFor="authPassword" className="mb-2 block text-sm font-semibold text-slate-700">
                  Password
                </label>
                <input
                  id="authPassword"
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Enter your password"
                  minLength={6}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-xl bg-indigo-600 px-5 py-3.5 font-semibold text-white shadow-lg shadow-indigo-200 transition hover:-translate-y-0.5 hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {authBusy
                  ? 'Please wait...'
                  : authMode === 'signup'
                    ? 'Create Account'
                    : 'Log In'}
              </button>
            </form>

            {authMode === 'login' && (
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={authBusy}
                className="mt-4 w-full text-right text-sm font-semibold text-indigo-600 hover:text-indigo-800"
              >
                Forgot Password?
              </button>
            )}

            {authMessage && (
              <p className="mt-5 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-700">
                {authMessage}
              </p>
            )}

            <p className="mt-8 text-center text-sm text-slate-500">
              {authMode === 'signup'
                ? 'Already have an account? '
                : "Don't have an account? "}
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'signup' ? 'login' : 'signup');
                  setAuthMessage('');
                }}
                className="font-bold text-indigo-600 hover:text-indigo-800"
              >
                {authMode === 'signup' ? 'Log In' : 'Sign Up'}
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  const userName =
    user.user_metadata?.full_name ||
    user.email?.split('@')[0] ||
    'User';

  const navItemClass = (isActive) =>
    `flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm transition ${
      isActive
        ? 'bg-indigo-600 font-semibold text-white shadow-lg shadow-indigo-950/30'
        : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`;

  const refactorChanges = refactorResult
    ? refactorResult.changes?.length
      ? refactorResult.changes
      : parseChangeList(refactorResult.explanation)
    : [];

  return (
    <div className={`min-h-screen bg-slate-100 text-slate-800 ${darkMode ? 'app-dark' : ''}`}>
      <div className="flex min-h-screen">
        {/* Sidebar backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar */}
        <aside
          aria-label="Main navigation"
          inert={!sidebarOpen}
          className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-y-auto bg-slate-950 text-white shadow-2xl transition-transform duration-300 ease-in-out ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              Menu
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="px-4 py-7">
            <p className="mb-4 px-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
              Workspace
            </p>

            <nav className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setActiveNav('dashboard');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={activeNav === 'dashboard' ? 'page' : undefined}
                className={navItemClass(activeNav === 'dashboard')}
              >
                <span>▦</span> Dashboard
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setActiveNav('analytics');
                  document.getElementById('analytics')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }}
                aria-current={activeNav === 'analytics' ? 'page' : undefined}
                className={navItemClass(activeNav === 'analytics')}
              >
                <span>▤</span> Analytics Dashboard
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setActiveNav('new-review');
                  setReviewResult(null);
                  setRefactorResult(null);
                  setRefactorCopied(false);
                  document.getElementById('new-review')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                  document.getElementById('code')?.focus({ preventScroll: true });
                }}
                aria-current={activeNav === 'new-review' ? 'page' : undefined}
                className={navItemClass(activeNav === 'new-review')}
              >
                <span>＋</span> New Review
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setActiveNav('history');
                  document.getElementById('review-history')?.scrollIntoView({
                    behavior: 'smooth',
                  });
                }}
                aria-current={activeNav === 'history' ? 'page' : undefined}
                className={navItemClass(activeNav === 'history')}
              >
                <span>◷</span> Review History
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setProfileName(userName);
                  setProfileMessage('');
                  setShowProfile(true);
                }}
                aria-current={showProfile ? 'page' : undefined}
                className={navItemClass(showProfile)}
              >
                <span>♙</span> My Profile
              </button>
            </nav>

            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setActiveNav('dashboard');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title="Back to Dashboard"
              className="mt-4 flex w-full items-center gap-3 rounded-xl border border-white/10 px-4 py-3 text-left text-sm text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <span>←</span> Back to Dashboard
            </button>

            <div className="mt-7 border-t border-white/10 pt-6">
              <p className="mb-4 px-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
                Settings
              </p>

              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                aria-pressed={darkMode}
                className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <span>{darkMode ? '☀️' : '🌙'}</span>
                {darkMode ? 'Light Mode' : 'Dark Mode'}
              </button>
            </div>
          </div>

          <div className="mt-auto border-t border-white/10 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-500 font-bold text-white">
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{userName}</p>
                <p className="truncate text-xs text-slate-400">{user.email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                handleLogout();
              }}
              className="mt-5 w-full rounded-xl border border-white/10 px-4 py-2.5 text-left text-sm text-slate-300 transition hover:border-red-400/30 hover:bg-red-500/10 hover:text-red-300"
            >
              ↪ Log Out
            </button>
          </div>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1">
          <header className="flex flex-col items-center justify-between gap-5 border-b border-slate-200 bg-white px-5 py-6 sm:px-8 lg:px-10 xl:grid xl:grid-cols-[1fr_auto_1fr] xl:items-center">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={sidebarOpen}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-xl text-slate-700 transition hover:bg-slate-50 xl:justify-self-start"
            >
              ☰
            </button>

            <h1 className="whitespace-nowrap text-center text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              AI Code Review Assistant
            </h1>

            <div className="flex flex-wrap items-center justify-center gap-3 xl:justify-self-end">
              <div className="hidden rounded-xl bg-slate-100 px-4 py-2 text-sm text-slate-600 2xl:block">
                <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                Workspace active
              </div>

              <button
                type="button"
                onClick={() => {
                  setProfileName(userName);
                  setProfileMessage('');
                  setShowProfile(true);
                }}
                className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                My Profile
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 md:hidden"
              >
                Logout
              </button>
            </div>
          </header>

          <div className="mx-auto max-w-7xl space-y-8 px-5 py-8 sm:px-8 lg:px-10">
            {/* Page heading */}
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Dashboard
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Welcome back, {userName}. Let's improve your code today.
              </p>
            </div>

            {/* Welcome banner */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 p-7 text-white shadow-xl shadow-indigo-200 sm:p-9">
              <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full bg-white/10" />
              <div className="absolute -bottom-28 right-40 h-64 w-64 rounded-full bg-purple-300/10" />

              <div className="relative z-10 max-w-2xl">
                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider">
                  AI powered code analysis
                </span>
                <h2 className="mt-5 text-2xl font-bold leading-tight sm:text-3xl">
                  Your code deserves a second look.
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-7 text-indigo-100 sm:text-base">
                  Detect issues, understand complexity and get AI-powered
                  suggestions to write cleaner and more reliable code.
                </p>
                <button
                  type="button"
                  onClick={() => document.getElementById('code')?.focus()}
                  className="mt-6 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 transition hover:bg-indigo-50"
                >
                  Start reviewing →
                </button>
              </div>
            </section>

            {/* Statistics */}
            <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
                <p className="text-sm font-semibold text-slate-500">Total Reviews</p>
                <h2 className="mt-5 text-3xl font-bold text-slate-900">
                  {history.length}
                </h2>
                <p className="mt-2 text-xs text-slate-400">
                  Your saved review activity
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
                <p className="text-sm font-semibold text-slate-500">Issues Found</p>
                <h2 className="mt-5 text-3xl font-bold text-slate-900">
                  {reviewResult?.totalIssues ?? 0}
                </h2>
                <p className="mt-2 text-xs text-slate-400">
                  Issues in the current review
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
                <p className="text-sm font-semibold text-slate-500">Code Quality</p>
                <h2 className="mt-5 text-3xl font-bold text-slate-900">
                  {reviewResult ? `${reviewResult.qualityScore}%` : '--'}
                </h2>
                <p className="mt-2 text-xs text-slate-400">
                  Current analysis quality score
                </p>
              </div>
            </section>

            {/* Analytics Dashboard */}
            <div id="analytics">
              <Analytics history={history} />
            </div>

            {/* Code editor */}
            <section id="new-review" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-6 py-5 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Start a New Code Review
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Paste your code or upload a JavaScript file for analysis.
                  </p>
                </div>
                <span className="w-fit rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                  ● AI Review
                </span>
              </div>

              <div className="space-y-5 p-6">
                <div className="max-w-xs">
                  <label htmlFor="language" className="mb-2 block text-sm font-semibold text-slate-700">
                    Programming Language
                  </label>
                  <select
                    id="language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  >
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="java">Java</option>
                    <option value="c">C</option>
                  </select>
                </div>

                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="code" className="text-sm font-semibold text-slate-700">
                      Your Source Code
                    </label>
                    <span className="text-xs text-slate-400">
                      {code.split('\n').length} lines
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
                    <div className="flex items-center justify-between border-b border-white/10 bg-slate-900 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full bg-red-400" />
                        <span className="h-3 w-3 rounded-full bg-amber-400" />
                        <span className="h-3 w-3 rounded-full bg-emerald-400" />
                      </div>
                      <span className="text-xs text-slate-400">
                        {fileName || `${language} editor`}
                      </span>
                    </div>

                    <textarea
                      id="code"
                      rows={13}
                      placeholder="// Paste your code here..."
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        setFileName('');
                        setMessage('');
                        setReviewResult(null);
                        setRefactorResult(null);
                        setRefactorCopied(false);
                      }}
                      spellCheck="false"
                      className="min-h-72 w-full resize-y bg-slate-950 p-5 font-mono text-sm leading-7 text-emerald-300 outline-none placeholder:text-slate-600"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-700">Upload source file</p>
                    <p className="mt-1 text-xs text-slate-500">
                      JavaScript (.js) files up to 5 MB
                    </p>
                  </div>
                  <div>
                    <label htmlFor="fileUpload" className="inline-flex cursor-pointer items-center rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50">
                      ↑ Choose File
                    </label>
                    <input
                      id="fileUpload"
                      type="file"
                      accept=".js,text/javascript"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </div>
                </div>

                {fileName && (
                  <p className="text-sm text-emerald-700">
                    ✓ Selected file: <strong>{fileName}</strong>
                  </p>
                )}

                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleReview}
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-4 text-sm font-bold text-white shadow-lg shadow-indigo-200 transition hover:-translate-y-0.5 hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {loading ? '⏳ Analysing Your Code...' : '✦ Review My Code'}
                  </button>

                  <button
                    type="button"
                    onClick={handleRefactor}
                    disabled={refactoring || !code.trim() || language !== 'javascript'}
                    title={language !== 'javascript' ? 'AI refactoring currently supports JavaScript only' : 'Refactor your JavaScript with AI'}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-4 text-sm font-bold text-white shadow-lg shadow-violet-200 transition hover:-translate-y-0.5 hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    {refactoring ? '⏳ Refactoring...' : '✦ Refactor My Code'}
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  AI-powered refactoring is currently available for JavaScript code.
                </p>

                {message && (
                  <div className={`rounded-xl border p-4 text-sm ${
                    message.toLowerCase().includes('unable') ||
                    message.toLowerCase().includes('failed') ||
                    message.toLowerCase().includes('error') ||
                    message.toLowerCase().includes('please')
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-indigo-100 bg-indigo-50 text-indigo-700'
                  }`}>
                    {loading && (
                      <span className="mr-2 inline-block h-3 w-3 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700" />
                    )}
                    {message}
                  </div>
                )}
              </div>
            </section>

            {/* AI Refactoring Results */}
            {refactorResult && (
              <section
                id="refactor-result"
                className="space-y-5 rounded-2xl border border-violet-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-widest text-violet-600">
                      AI refactoring complete
                    </span>
                    <h2 className="mt-1 text-2xl font-bold text-slate-900">
                      Refactored Code
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Compare your original JavaScript with the AI-refactored version.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopyRefactoredCode}
                      className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      {refactorCopied ? '✓ Copied!' : 'Copy Refactored Code'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadRefactoredCode}
                      className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700"
                    >
                      ↓ Download Refactored Code
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                  <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
                    <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                      <h3 className="text-sm font-bold text-slate-800">Original Code</h3>
                    </div>
                    <pre className="max-h-[500px] overflow-auto bg-slate-950 p-5 text-xs leading-6 text-slate-200">
                      <code>{refactorResult.originalCode}</code>
                    </pre>
                  </div>

                  <div className="min-w-0 overflow-hidden rounded-xl border border-violet-200">
                    <div className="border-b border-violet-100 bg-violet-50 px-4 py-3">
                      <h3 className="text-sm font-bold text-violet-800">AI Refactored Code</h3>
                    </div>
                    <pre className="max-h-[500px] overflow-auto bg-slate-950 p-5 text-xs leading-6 text-emerald-300">
                      <code>{refactorResult.refactoredCode}</code>
                    </pre>
                  </div>
                </div>

                <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-5">
                  <h3 className="font-bold text-slate-900">Changes Made by AI</h3>
                  {refactorChanges.length > 0 ? (
                    <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-slate-700 marker:text-violet-600">
                      {refactorChanges.map((change, index) => (
                        <li key={index}>{change}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-7 text-slate-700">
                      Refactoring completed successfully.
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* Review results */}
            {reviewResult && (
              <section className="space-y-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-widest text-indigo-600">
                      Analysis complete
                    </span>
                    <h2 className="mt-1 text-2xl font-bold text-slate-900">
                      Review Results
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Detailed analysis of your submitted code.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
                  >
                    ↓ Download PDF Report
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {[
                    { label: 'Language', value: reviewResult.language, icon: '⌘' },
                    { label: 'Lines of Code', value: reviewResult.linesOfCode, icon: '▤' },
                    { label: 'Total Issues', value: reviewResult.totalIssues, icon: '⚠' },
                    { label: 'Quality Score', value: `${reviewResult.qualityScore}%`, icon: '✓' },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <span className="text-xl text-indigo-600">{item.icon}</span>
                      <p className="mt-3 text-xs font-semibold text-slate-500">{item.label}</p>
                      <h3 className="mt-1 break-words text-xl font-bold capitalize text-slate-900">
                        {item.value}
                      </h3>
                    </div>
                  ))}
                </div>

                {/* Complexity */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-bold text-slate-900">
                    Code Complexity Analysis
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Structural measurements of your code.
                  </p>

                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {[
                      { label: 'Functions', value: reviewResult.functions },
                      { label: 'Variables', value: reviewResult.variables },
                      { label: 'Cyclomatic Complexity', value: reviewResult.cyclomaticComplexity },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl bg-slate-50 p-5">
                        <p className="text-sm text-slate-500">{item.label}</p>
                        <p className="mt-2 text-2xl font-bold text-slate-900">
                          {item.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Quality score */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        Code Quality Score
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        Based on the configured static analysis.
                      </p>
                    </div>
                    <span className="text-3xl font-bold text-indigo-600">
                      {reviewResult.qualityScore}%
                    </span>
                  </div>

                  <div className="mt-5 h-3 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${
                        reviewResult.qualityScore >= 80
                          ? 'bg-emerald-500'
                          : reviewResult.qualityScore >= 50
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, reviewResult.qualityScore))}%`,
                      }}
                    />
                  </div>

                  <p className="mt-3 text-sm font-medium text-slate-600">
                    {reviewResult.qualityScore >= 80
                      ? 'Good code quality!'
                      : reviewResult.qualityScore >= 50
                        ? 'Code needs some improvements.'
                        : 'Code needs significant improvements.'}
                  </p>
                </div>

                {/* Detected issues */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-bold text-slate-900">
                      Detected Issues
                    </h3>
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
                      {reviewResult.issues.length} Found
                    </span>
                  </div>

                  <div className="mt-5 space-y-3">
                    {reviewResult.issues.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
                        ✓ No issues detected by the configured ESLint rules!
                      </p>
                    ) : (
                      reviewResult.issues.map((issue, index) => (
                        <div key={index} className="rounded-xl border border-amber-200 bg-amber-50/50 p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                              {issue.severity || 'Warning'}
                            </span>
                            <span className="text-xs text-slate-500">
                              Line {issue.line ?? 0}
                            </span>
                          </div>
                          <p className="mt-3 text-sm font-semibold text-slate-800">
                            {issue.message || 'No description available'}
                          </p>
                          <p className="mt-2 text-xs text-slate-500">
                            Rule: {issue.rule || 'General'}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Suggestions */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-bold text-slate-900">
                    Suggested Fixes
                  </h3>
                  <div className="mt-5 space-y-3">
                    {reviewResult.suggestions.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
                        ✓ No suggestions needed. Your code passed the configured checks!
                      </p>
                    ) : (
                      reviewResult.suggestions.map((item, index) => (
                        <div key={index} className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-5">
                          <p className="font-semibold text-slate-800">
                            {item.rule || 'General'}
                          </p>
                          <p className="mt-2 text-sm text-slate-600">
                            {item.message || 'No description available.'}
                          </p>
                          <p className="mt-2 text-xs text-slate-500">
                            Line: {item.line ?? 0}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Logical risks */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-bold text-slate-900">
                    Logical Risks
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Additional checks for possible logical problems in your code.
                  </p>

                  <div className="mt-5 space-y-3">
                    {reviewResult.logicalRisks.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
                        ✓ No logical risks detected by the additional checks.
                      </p>
                    ) : (
                      reviewResult.logicalRisks.map((risk, index) => (
                        <div key={index} className="rounded-xl border border-rose-100 bg-rose-50 p-4">
                          <p className="text-xs font-bold uppercase tracking-wide text-rose-700">
                            Logical Risk {index + 1}
                          </p>
                          <p className="mt-2 text-sm text-slate-700">{risk}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Improved code */}
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-6 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        Improved Code
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {reviewResult.fixesApplied
                          ? 'ESLint automatically applied the fixes it supports.'
                          : 'No automatic fixes were needed or applied.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleCopyImprovedCode}
                        className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {copied ? '✓ Copied!' : 'Copy Code'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadImprovedCode}
                        className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                      >
                        ↓ Download
                      </button>
                    </div>
                  </div>

                  <pre className="max-h-[550px] overflow-auto bg-slate-950 p-6 text-sm leading-7 text-emerald-300">
                    <code>{reviewResult.improvedCode}</code>
                  </pre>
                </div>

                {/* AI review */}
                <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50 p-6 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-xl text-white">
                      ✦
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        AI Code Review
                      </h3>
                      <p className="text-xs text-indigo-600">
                        AI-powered explanation and recommendations
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 whitespace-pre-wrap rounded-xl border border-indigo-100 bg-white p-5 text-sm leading-7 text-slate-700">
                    {reviewResult.aiReview}
                  </div>
                </div>
              </section>
            )}

            {/* Review history with search and filters */}
            <section id="review-history" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Review History
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Search, filter, view and manage your previous code reviews.
                  </p>
                </div>

                <span className="w-fit rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">
                  {history.length} Saved Reviews
                </span>
              </div>

              {/* Search and filters */}
              <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="md:col-span-1">
                  <label htmlFor="historySearch" className="mb-2 block text-xs font-semibold text-slate-600">
                    Search by file name
                  </label>
                  <input
                    id="historySearch"
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search reviews..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label htmlFor="historyLanguage" className="mb-2 block text-xs font-semibold text-slate-600">
                    Filter by language
                  </label>
                  <select
                    id="historyLanguage"
                    value={historyLanguage}
                    onChange={(e) => setHistoryLanguage(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  >
                    <option value="all">All Languages</option>
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="java">Java</option>
                    <option value="c">C</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="historySort" className="mb-2 block text-xs font-semibold text-slate-600">
                    Sort reviews
                  </label>
                  <select
                    id="historySort"
                    value={historySort}
                    onChange={(e) => setHistorySort(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="score-high">Highest Quality Score</option>
                    <option value="score-low">Lowest Quality Score</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Showing {filteredHistory.length} of {history.length} reviews
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHistorySearch('');
                      setHistoryLanguage('all');
                      setHistorySort('newest');
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    Clear Filters
                  </button>

                  <button
                    type="button"
                    onClick={loadReviewHistory}
                    disabled={historyLoading}
                    className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-50"
                  >
                    {historyLoading ? 'Refreshing...' : '↻ Refresh'}
                  </button>
                </div>
              </div>

              <div className="mt-6">
                {historyLoading ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Loading your saved reviews...
                  </div>
                ) : history.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl text-indigo-600">
                      ◷
                    </div>
                    <h3 className="mt-4 font-bold text-slate-800">
                      No reviews yet
                    </h3>
                    <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
                      Complete your first code review and it will appear here.
                    </p>
                  </div>
                ) : filteredHistory.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
                    <h3 className="font-bold text-slate-800">
                      No matching reviews found
                    </h3>
                    <p className="mt-2 text-sm text-slate-500">
                      Try another search term or change your filters.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setHistorySearch('');
                        setHistoryLanguage('all');
                      }}
                      className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                      Clear Search and Filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    {filteredHistory.map((entry) => (
                      <div key={entry.id} className="rounded-xl border border-slate-200 p-5 transition hover:border-indigo-200 hover:shadow-md">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate font-bold text-slate-900">
                              {entry.fileName}
                            </h3>
                            <p className="mt-1 text-xs text-slate-400">
                              {entry.date}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold capitalize text-indigo-700">
                            {entry.result.language}
                          </span>
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-3">
                          <div className="rounded-lg bg-slate-50 p-3">
                            <p className="text-xs text-slate-500">Issues Found</p>
                            <p className="mt-1 text-xl font-bold text-slate-900">
                              {entry.result.totalIssues ?? entry.result.issues?.length ?? 0}
                            </p>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-3">
                            <p className="text-xs text-slate-500">Quality Score</p>
                            <p className="mt-1 text-xl font-bold text-emerald-600">
                              {entry.result.qualityScore}%
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleViewHistory(entry)}
                            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
                          >
                            View Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHistory(entry.id)}
                            className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-8 border-t border-slate-100 pt-6 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('dashboard');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  title="Back to Dashboard"
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700"
                >
                  ← Back to Dashboard
                </button>
              </div>
            </section>

            <footer className="pb-5 text-center text-xs text-slate-400">
              © 2026 CodeReview AI · AI-powered code analysis assistant
            </footer>
          </div>
        </main>
      </div>

      {/* Profile management modal */}
      {showProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4 py-8">
          <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  My Profile
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Manage your account details.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowProfile(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg text-slate-600 hover:bg-slate-200"
                aria-label="Close profile"
              >
                ×
              </button>
            </div>

            <div className="mb-6 flex items-center gap-4 rounded-2xl bg-indigo-50 p-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-xl font-bold text-white">
                {profileName.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="min-w-0">
                <p className="font-bold text-slate-900">{profileName || userName}</p>
                <p className="break-all text-sm text-slate-500">{user.email}</p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div>
                <label htmlFor="profileName" className="mb-2 block text-sm font-semibold text-slate-700">
                  Full Name
                </label>
                <input
                  id="profileName"
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                />
              </div>

              <div>
                <label htmlFor="profileEmail" className="mb-2 block text-sm font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  id="profileEmail"
                  type="email"
                  value={user.email || ''}
                  readOnly
                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-500 outline-none"
                />
                <p className="mt-2 text-xs text-slate-400">
                  This is your login email address.
                </p>
              </div>

              <button
                type="submit"
                disabled={profileBusy}
                className="w-full rounded-xl bg-indigo-600 px-5 py-3.5 font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {profileBusy ? 'Saving...' : 'Save Profile'}
              </button>
            </form>

            {profileMessage && (
              <p className="mt-4 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-700">
                {profileMessage}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
