const state = {
  activeView: 'overview',
  toastTimer: null,
  activeThreadId: 'maya',
  inboxFilter: 'all',
  appointmentYear: '2026',
  activeReportId: 'xray',
  viewerZoom: 100,
  viewerContrast: 100,
  viewerRotation: 0,
  enhancerFileUrl: null,
  bookingTrigger: null,
  previousBodyOverflow: '',
};

const viewLabels = {
  overview: 'Overview',
  messages: 'Messages',
  appointments: 'Appointments',
  'care-plan': 'My care plan',
  records: 'Health records',
  help: 'Help center',
  settings: 'Settings',
};

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const appShell = $('.app-shell');
const mainContent = $('#mainContent');
const sidebar = $('#sidebar');
const sidebarBackdrop = $('#sidebarBackdrop');
const sidebarClose = $('#sidebarClose');
const menuButton = $('#menuButton');
const modalBackdrop = $('#modalBackdrop');
const modal = $('.modal');
const modalClose = $('#modalClose');
const modalConfirm = $('#modalConfirm');
const pageTitle = $('#pageTitle');
const simpleTitle = $('#simpleTitle');
const toast = $('#toast');
const globalSearch = $('#globalSearch');
const notificationButton = $('#notificationButton');
const overviewDateFilter = $('#dateFilter');
const recordSearchInput = $('.table-search input');
const appointmentYearButton = $('.timeline-panel .date-filter');
const conversationBody = $('.conversation-body');
const conversationAvatar = $('.conversation-header .avatar');
const conversationName = $('.conversation-header strong');
const conversationStatus = $('.conversation-header small');
const messageComposer = $('#messageComposer');
const messageInput = $('#messageInput');
const overviewCareProgressRing = $('.care-panel .progress-ring');
const overviewCareProgressValue = $('.care-panel .progress-ring strong');
const overviewCareSummary = $('.care-panel .progress-copy p');
const careHeroRing = $('.large-ring');
const careHeroRingValue = $('.large-ring strong');
const careHeroProgressBar = $('.care-hero .large-progress span');
const careHeroCompletionText = $('.care-hero-copy small');
const reportType = $('#reportType');
const reportTitle = $('#reportTitle');
const reportMeta = $('#reportMeta');
const reportStatus = $('#reportStatus');
const reportInsightList = $('#reportInsightList');
const scanFilm = $('#scanFilm');
const viewerState = $('#viewerState');
const doctorNote = $('#doctorNote');
const recordUploadInput = $('#recordUploadInput');
const enhancerPreview = $('#enhancerPreview');
const readinessScore = $('#readinessScore');
const readinessLabel = $('#readinessLabel');
const enhancementSteps = $$('#enhancementSteps .enhancement-step');

const viewPanels = $$('.view');
const navItems = $$('.nav-item[data-view]');
const viewTargetButtons = $$('[data-view-target]');
const actionButtons = $$('[data-action]');
const inboxRows = $$('.inbox-row');
const inboxFilterButtons = $$('.filter-tabs button');
const overviewMessageButtons = $$('.message-item');
const recordRows = $$('.records-table .record-row:not(.record-header)');
const viewerControls = $$('.viewer-control');
const enhancerActions = $$('[data-enhancer-action]');
const appointmentTimelineItems = $$('.timeline-item');
const carePlanButtons = $$('.check-button');
const carePlanCardTitles = $$('.plan-card h2').map(title => title.textContent.trim());

const inboxThreads = [
  {
    id: 'maya',
    name: 'Dr. Maya Chen',
    initials: 'MC',
    avatarClass: 'avatar-blue',
    presence: 'Usually replies within a few hours',
    dateLabel: 'Today',
    status: 'unread',
    messages: [
      {
        from: 'doctor',
        text: 'Your lab results are back, Alex. Everything looks good overall. Your cholesterol is trending in the right direction.',
        time: '9:42 AM',
      },
      {
        from: 'patient',
        text: 'That is great to hear! Is there anything I should focus on before our next appointment?',
        time: '9:51 AM',
      },
      {
        from: 'doctor',
        text: 'Keep up the regular movement and balanced meals. I have added a short guide to your care plan.',
        time: '10:02 AM',
      },
    ],
  },
  {
    id: 'jordan',
    name: 'Jordan Kim, RN',
    initials: 'JK',
    avatarClass: 'avatar-green',
    presence: 'Replies before the end of the day',
    dateLabel: 'Yesterday',
    status: 'unread',
    messages: [
      {
        from: 'doctor',
        text: 'Just checking in - how are you feeling after starting the new routine?',
        time: 'Yesterday',
      },
      {
        from: 'patient',
        text: 'A lot steadier. The reminders are helping.',
        time: 'Yesterday',
      },
      {
        from: 'doctor',
        text: "Great. Let's keep the same plan through the weekend.",
        time: 'Yesterday',
      },
    ],
  },
  {
    id: 'care-team',
    name: 'CareReady Health care team',
    initials: 'CT',
    avatarClass: 'avatar-lavender',
    presence: 'Care team updates twice a week',
    dateLabel: 'Mon',
    status: 'archived',
    messages: [
      {
        from: 'doctor',
        text: 'Your appointment reminder for July 18 is ready. Please review the visit details when you have a minute.',
        time: 'Mon',
      },
      {
        from: 'patient',
        text: 'Thanks, I will review it tonight.',
        time: 'Mon',
      },
      {
        from: 'doctor',
        text: 'Perfect. We will keep everything queued for the visit.',
        time: 'Mon',
      },
    ],
  },
];

const appointmentYears = ['2026', '2026', '2025'];

const reportReviewData = {
  xray: {
    type: 'Imaging study',
    title: 'Chest X-ray, PA view',
    meta: 'Uploaded 14 Jul 2026 | Requested by Dr. Rahman',
    status: 'Needs clinical review',
    note: 'Please compare with previous imaging before final plan.',
    insights: [
      ['Extracted report text', 'Radiology text is ready beside the image for review.'],
      ['Useful comparison', 'Prior chest image is not attached to this visit.'],
      ['Decision support note', 'Confirm findings against symptoms, vitals, and clinician exam.'],
    ],
  },
  cbc: {
    type: 'Lab result',
    title: 'CBC and CRP panel',
    meta: 'Uploaded 28 Jun 2026 | Shared by MedLab Central',
    status: 'Reviewed by care team',
    note: 'Reviewed. Keep visible for the July follow-up visit.',
    insights: [
      ['Key values extracted', 'WBC, hemoglobin, platelets, and CRP are grouped for quick scan.'],
      ['Trend support', 'Compare with the previous CBC before changing the care plan.'],
      ['Care context', 'Patient-reported fatigue is linked from recent messages.'],
    ],
  },
  discharge: {
    type: 'Clinical note',
    title: 'Discharge summary',
    meta: 'Uploaded 12 Jun 2026 | Hospital medicine',
    status: 'Current reference',
    note: 'Use medication changes as the reconciliation baseline.',
    insights: [
      ['Timeline extracted', 'Admission date, discharge date, and follow-up window are highlighted.'],
      ['Medication context', 'Medication changes are grouped for reconciliation.'],
      ['Follow-up support', 'Recommended follow-up is linked to the appointment timeline.'],
    ],
  },
};

function getThread(threadId) {
  return inboxThreads.find(thread => thread.id === threadId);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function setSidebarOpen(isOpen) {
  sidebar.classList.toggle('open', isOpen);
  document.body.classList.toggle('sidebar-open', isOpen);
  menuButton.setAttribute('aria-expanded', String(isOpen));
  menuButton.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');

  if (sidebarBackdrop) {
    sidebarBackdrop.hidden = !isOpen;
  }

  if (mainContent) {
    mainContent.setAttribute('aria-hidden', String(isOpen));
    if ('inert' in mainContent) {
      mainContent.inert = isOpen;
    }
  }
}

function setView(view) {
  const previousView = state.activeView;
  state.activeView = view;
  const panelView = ['help', 'settings'].includes(view) ? 'simple' : view;

  viewPanels.forEach(panel => {
    const isActive = panel.dataset.viewPanel === panelView;
    panel.classList.toggle('active-view', isActive);
    panel.hidden = !isActive;
    panel.setAttribute('aria-hidden', String(!isActive));
  });

  navItems.forEach(item => {
    const isActive = item.dataset.view === view;
    item.classList.toggle('active', isActive);
    if (isActive) {
      item.setAttribute('aria-current', 'page');
    } else {
      item.removeAttribute('aria-current');
    }
  });

  pageTitle.textContent = viewLabels[view] || 'Overview';
  if (simpleTitle && panelView === 'simple') {
    simpleTitle.textContent = viewLabels[view] || 'Help center';
  }

  setSidebarOpen(false);

  if (previousView !== view) {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  }
}

function updateUnreadCounts() {
  const unreadCount = inboxThreads.filter(thread => thread.status === 'unread').length;
  $$('.messages-panel .count-pill, .inbox-list .count-pill').forEach(pill => {
    pill.textContent = `${unreadCount} new`;
  });
}

function updateInboxList() {
  const visibleThreads = inboxThreads.filter(thread => state.inboxFilter === 'all' || thread.status === state.inboxFilter);

  inboxRows.forEach((row, index) => {
    const thread = inboxThreads[index];
    if (!thread) return;

    const visible = visibleThreads.some(item => item.id === thread.id);
    row.hidden = !visible;
    row.classList.toggle('selected-row', thread.id === state.activeThreadId);
    row.setAttribute('aria-pressed', thread.id === state.activeThreadId ? 'true' : 'false');
  });

  inboxFilterButtons.forEach((button, index) => {
    const filter = ['all', 'unread', 'archived'][index] || 'all';
    const selected = filter === state.inboxFilter;
    button.dataset.filter = filter;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });

  updateUnreadCounts();

  const activeThread = getThread(state.activeThreadId);
  const activeVisible = activeThread && (state.inboxFilter === 'all' || activeThread.status === state.inboxFilter);

  if (!activeVisible && visibleThreads.length) {
    state.activeThreadId = visibleThreads[0].id;
    renderConversation(state.activeThreadId);
  }
}

function renderConversation(threadId) {
  const thread = getThread(threadId) || inboxThreads[0];
  if (!thread) return;

  state.activeThreadId = thread.id;

  conversationAvatar.className = `avatar ${thread.avatarClass}`;
  conversationAvatar.textContent = thread.initials;
  conversationName.textContent = thread.name;
  conversationStatus.innerHTML = `<span class="online-dot" aria-hidden="true"></span> ${thread.presence}`;

  conversationBody.innerHTML = '';

  const date = document.createElement('div');
  date.className = 'conversation-date';
  date.textContent = thread.dateLabel;
  conversationBody.appendChild(date);

  thread.messages.forEach(message => {
    const bubble = document.createElement('div');
    bubble.className = `bubble ${message.from === 'patient' ? 'patient-bubble' : 'doctor-bubble'}`;

    const paragraph = document.createElement('p');
    paragraph.textContent = message.text;

    const time = document.createElement('time');
    time.textContent = message.time;

    bubble.append(paragraph, time);
    conversationBody.appendChild(bubble);
  });

  conversationBody.scrollTop = conversationBody.scrollHeight;
  updateInboxList();
}

function selectThread(threadId, options = {}) {
  const { openView = false, ensureVisible = false } = options;
  const thread = getThread(threadId);
  if (!thread) return;

  if (ensureVisible && state.inboxFilter !== 'all' && thread.status !== state.inboxFilter) {
    state.inboxFilter = 'all';
  }

  if (openView || state.activeView !== 'messages') {
    setView('messages');
  }

  renderConversation(thread.id);
}

function applyInboxFilter(filter) {
  state.inboxFilter = filter;
  updateInboxList();
}

function applyAppointmentYear(year) {
  state.appointmentYear = year;
  appointmentYearButton.innerHTML = `${year} <span aria-hidden="true">⌄</span>`;

  appointmentTimelineItems.forEach((item, index) => {
    item.dataset.year = appointmentYears[index] || '2026';
    item.hidden = item.dataset.year !== year;
  });
}

function updateViewerState() {
  if (!scanFilm || !viewerState) return;

  scanFilm.style.transform = `scale(${state.viewerZoom / 100}) rotate(${state.viewerRotation}deg)`;
  scanFilm.style.filter = `contrast(${state.viewerContrast}%)`;
  viewerState.textContent = `Zoom ${state.viewerZoom}% | Contrast ${state.viewerContrast}%`;
}

function renderReportInsights(report) {
  if (!reportInsightList) return;

  reportInsightList.innerHTML = '';

  report.insights.forEach(([title, copy]) => {
    const item = document.createElement('div');
    const heading = document.createElement('strong');
    const paragraph = document.createElement('p');

    heading.textContent = title;
    paragraph.textContent = copy;
    item.append(heading, paragraph);
    reportInsightList.appendChild(item);
  });
}

function selectReport(reportId) {
  const report = reportReviewData[reportId];
  if (!report) return;

  state.activeReportId = reportId;
  state.viewerZoom = 100;
  state.viewerContrast = reportId === 'xray' ? 110 : 100;
  state.viewerRotation = 0;

  if (reportType) reportType.textContent = report.type;
  if (reportTitle) reportTitle.textContent = report.title;
  if (reportMeta) reportMeta.textContent = report.meta;
  if (reportStatus) reportStatus.textContent = report.status;
  if (doctorNote) doctorNote.value = report.note;

  recordRows.forEach(row => {
    const selected = row.dataset.reportId === reportId;
    row.classList.toggle('selected-record', selected);
    row.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });

  renderReportInsights(report);
  updateViewerState();
}

function adjustViewer(action) {
  if (action === 'zoom-in') state.viewerZoom = Math.min(state.viewerZoom + 25, 175);
  if (action === 'zoom-out') state.viewerZoom = Math.max(state.viewerZoom - 25, 75);
  if (action === 'contrast') state.viewerContrast = state.viewerContrast >= 140 ? 90 : state.viewerContrast + 10;
  if (action === 'rotate') state.viewerRotation = (state.viewerRotation + 90) % 360;

  updateViewerState();
}

function setEnhancementStepState(completedCount) {
  enhancementSteps.forEach((step, index) => {
    const isComplete = index < completedCount;
    step.classList.toggle('complete', isComplete);
    step.classList.toggle('active', index === completedCount && completedCount < enhancementSteps.length);
  });
}

function renderDocumentPreview({ fileName = 'Chest X-ray image', fileType = 'XR', imageUrl = '' } = {}) {
  if (!enhancerPreview) return;

  enhancerPreview.innerHTML = '';

  if (imageUrl) {
    const image = document.createElement('img');
    image.src = imageUrl;
    image.alt = `${fileName} preview`;
    enhancerPreview.appendChild(image);
    return;
  }

  const preview = document.createElement('div');
  preview.className = 'preview-document';

  const type = document.createElement('span');
  type.textContent = fileType;

  const name = document.createElement('strong');
  name.textContent = fileName;

  const status = document.createElement('small');
  status.textContent = 'Contrast balanced | Borders cropped | Text ready';

  preview.append(type, name, status);
  enhancerPreview.appendChild(preview);
}

function prepareDocumentForReview(file) {
  if (state.enhancerFileUrl) {
    URL.revokeObjectURL(state.enhancerFileUrl);
    state.enhancerFileUrl = null;
  }

  const fileName = file?.name || 'Sample chest X-ray report';
  const isImage = file?.type?.startsWith('image/');
  const fileType = file?.type?.includes('pdf') ? 'PDF' : isImage ? 'IMG' : 'DOC';

  if (isImage) {
    state.enhancerFileUrl = URL.createObjectURL(file);
  }

  renderDocumentPreview({
    fileName,
    fileType,
    imageUrl: state.enhancerFileUrl || '',
  });

  if (readinessScore) readinessScore.textContent = file ? '94%' : '88%';
  if (readinessLabel) readinessLabel.textContent = file ? 'Prepared for doctor review' : 'Ready for doctor review';
  setEnhancementStepState(file ? 3 : 2);
}

function openDocumentUpload() {
  setView('records');
  recordUploadInput?.click();
}

function handleEnhancerAction(action) {
  if (action === 'prepare') {
    prepareDocumentForReview(recordUploadInput?.files?.[0] || null);
    showToast('Document prepared for doctor review.');
  }

  if (action === 'handoff') {
    setEnhancementStepState(3);
    if (readinessScore) readinessScore.textContent = '96%';
    if (readinessLabel) readinessLabel.textContent = 'Ready in doctor queue';
    showToast('Prepared report added to the doctor review queue.');
  }
}

function updateCarePlanSummary() {
  const completedGoals = carePlanButtons.filter(button => button.classList.contains('done')).length;
  const totalGoals = carePlanButtons.length;
  const completionPercent = totalGoals ? Math.round((completedGoals / totalGoals) * 100) : 0;
  const remainingGoals = Math.max(totalGoals - completedGoals, 0);
  const summaryTail =
    remainingGoals === 0
      ? 'All steps are complete for today.'
      : remainingGoals === 1
        ? 'One more step to go.'
        : `${remainingGoals} steps remain.`;

  if (overviewCareProgressValue) overviewCareProgressValue.textContent = `${completionPercent}%`;
  if (overviewCareProgressRing) overviewCareProgressRing.style.setProperty('--progress', `${completionPercent * 3.6}deg`);
  if (overviewCareSummary) overviewCareSummary.textContent = `${completedGoals} of ${totalGoals} daily goals complete. ${summaryTail}`;

  if (careHeroRingValue) careHeroRingValue.textContent = `${completionPercent}`;
  if (careHeroCompletionText) careHeroCompletionText.textContent = `${completionPercent}% complete this week`;
  if (careHeroProgressBar) careHeroProgressBar.style.width = `${completionPercent}%`;
  if (careHeroRing) careHeroRing.style.setProperty('--progress', `${completionPercent}%`);
}

function getModalFocusableElements() {
  const focusableSelector = [
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');

  return $$(focusableSelector, modal).filter(element => element.offsetParent !== null);
}

function focusModalInitialControl() {
  const target = $('select, input, textarea, button:not(.modal-close)', modal) || modalClose;
  target.focus({ preventScroll: true });
}

function openBookingModal(trigger = document.activeElement) {
  if (modalBackdrop.classList.contains('open')) return;

  state.bookingTrigger = trigger instanceof HTMLElement ? trigger : null;
  state.previousBodyOverflow = document.body.style.overflow;

  modalBackdrop.classList.add('open');
  document.body.style.overflow = 'hidden';
  if (appShell) {
    appShell.setAttribute('aria-hidden', 'true');
    if ('inert' in appShell) appShell.inert = true;
  }

  requestAnimationFrame(() => {
    focusModalInitialControl();
  });
}

function closeBookingModal() {
  if (!modalBackdrop.classList.contains('open')) return;

  modalBackdrop.classList.remove('open');
  document.body.style.overflow = state.previousBodyOverflow;
  if (appShell) {
    appShell.removeAttribute('aria-hidden');
    if ('inert' in appShell) appShell.inert = false;
  }

  const trigger = state.bookingTrigger;
  state.bookingTrigger = null;

  if (trigger && trigger.isConnected && typeof trigger.focus === 'function') {
    trigger.focus({ preventScroll: true });
  }
}

function handleModalKeydown(event) {
  if (!modalBackdrop.classList.contains('open')) return;

  if (event.key === 'Escape') {
    event.preventDefault();
    closeBookingModal();
    return;
  }

  if (event.key !== 'Tab') return;

  const focusableElements = getModalFocusableElements();
  if (!focusableElements.length) {
    event.preventDefault();
    modalClose.focus({ preventScroll: true });
    return;
  }

  const first = focusableElements[0];
  const last = focusableElements[focusableElements.length - 1];

  if (!modal.contains(document.activeElement)) {
    event.preventDefault();
    first.focus({ preventScroll: true });
    return;
  }

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

async function copyCarePlanLink() {
  const shareUrl = `${window.location.origin}${window.location.pathname}#care-plan`;

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Care plan link copied to clipboard.');
      return;
    } catch {
      // Fall through to the honest fallback message below.
    }
  }

  showToast('Care plan link is ready to copy from the address bar.');
}

function wireToastButton(selector, message, { preventDefault = false } = {}) {
  $$(selector).forEach(button => {
    button.type = 'button';
    button.addEventListener('click', event => {
      if (preventDefault) event.preventDefault();
      showToast(message);
    });
  });
}

navItems.forEach(item => item.addEventListener('click', () => setView(item.dataset.view)));
viewTargetButtons.forEach(button => button.addEventListener('click', () => setView(button.dataset.viewTarget)));

actionButtons.forEach(button => {
  button.addEventListener('click', () => {
    const action = button.dataset.action;

    if (action === 'book') openBookingModal(button);
    if (action === 'compose') {
      setView('messages');
      setTimeout(() => $('#messageInput')?.focus({ preventScroll: true }), 250);
    }
    if (action === 'dismiss-insight') {
      button.closest('.insight-banner')?.remove();
      showToast('Insight dismissed');
    }
    if (action === 'connect') showToast('Device connection flow is ready for your wearable provider.');
    if (action === 'join') showToast('Your secure video room will open 10 minutes before the visit.');
    if (action === 'reschedule') showToast('Rescheduling options are ready in your inbox.');
    if (action === 'share') copyCarePlanLink();
    if (action === 'upload') openDocumentUpload();
  });
});

recordRows.forEach(row => {
  row.addEventListener('click', () => selectReport(row.dataset.reportId));
});

viewerControls.forEach(button => {
  button.addEventListener('click', () => adjustViewer(button.dataset.viewerAction));
});

enhancerActions.forEach(button => {
  button.addEventListener('click', () => handleEnhancerAction(button.dataset.enhancerAction));
});

recordUploadInput?.addEventListener('change', event => {
  const [file] = event.target.files;
  if (!file) return;

  prepareDocumentForReview(file);
  showToast(`${file.name} is prepared for doctor review.`);
});

inboxRows.forEach((row, index) => {
  const thread = inboxThreads[index];
  if (!thread) return;

  row.dataset.threadId = thread.id;
  row.dataset.status = thread.status;
  row.type = 'button';
  row.addEventListener('click', () => selectThread(thread.id, { openView: false }));
});

overviewMessageButtons.forEach((button, index) => {
  const thread = inboxThreads[index];
  if (!thread) return;

  button.dataset.threadId = thread.id;
  button.type = 'button';
  button.addEventListener('click', () => selectThread(thread.id, { openView: true, ensureVisible: true }));
});

appointmentTimelineItems.forEach((item, index) => {
  item.dataset.year = appointmentYears[index] || '2026';
});

carePlanButtons.forEach(button => {
  button.type = 'button';
  const cardTitle = carePlanCardTitles[carePlanButtons.indexOf(button)] || 'Care goal';

  const updateLabel = () => {
    const isDone = button.classList.contains('done');
    button.setAttribute('aria-pressed', isDone ? 'true' : 'false');
    button.setAttribute('aria-label', `${cardTitle}: ${isDone ? 'mark as incomplete' : 'mark as complete'}`);
  };

  updateLabel();

  button.addEventListener('click', () => {
    const isDone = button.classList.toggle('done');
    button.textContent = isDone ? '✓' : '+';
    updateLabel();
    updateCarePlanSummary();
    showToast(isDone ? 'Care goal marked complete.' : 'Care goal reopened.');
  });
});

modalClose.addEventListener('click', closeBookingModal);
modalConfirm.addEventListener('click', () => {
  closeBookingModal();
  showToast('Appointment request sent to your care team');
});

modalBackdrop.addEventListener('click', event => {
  if (event.target === modalBackdrop) closeBookingModal();
});

sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
sidebarClose.addEventListener('click', () => setSidebarOpen(false));

menuButton.addEventListener('click', () => {
  setSidebarOpen(!sidebar.classList.contains('open'));
});

appointmentYearButton.type = 'button';
appointmentYearButton.addEventListener('click', () => {
  applyAppointmentYear(state.appointmentYear === '2026' ? '2025' : '2026');
});

notificationButton.addEventListener('click', () => showToast('You have 2 unread messages waiting in your inbox.'));
overviewDateFilter.addEventListener('click', () => showToast('Date range controls are ready to connect to your health data.'));

recordSearchInput.addEventListener('input', event => {
  const query = event.target.value.toLowerCase().trim();

  recordRows.forEach(row => {
    const matches = !query || row.textContent.toLowerCase().includes(query);
    row.hidden = !matches;
  });
});

inboxFilterButtons.forEach((button, index) => {
  const filter = ['all', 'unread', 'archived'][index] || 'all';
  button.dataset.filter = filter;
  button.type = 'button';
  button.addEventListener('click', () => applyInboxFilter(filter));
});

globalSearch.addEventListener('input', event => {
  const query = event.target.value.toLowerCase().trim();
  if (query.length < 3) return;

  const match = Object.entries(viewLabels).find(([, label]) => label.toLowerCase().includes(query));
  if (match) setView(match[0]);
});

document.addEventListener('keydown', event => {
  if (modalBackdrop.classList.contains('open')) {
    handleModalKeydown(event);
    return;
  }

  if (sidebar.classList.contains('open') && event.key === 'Escape') {
    event.preventDefault();
    setSidebarOpen(false);
    return;
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    globalSearch.focus({ preventScroll: true });
  }
});

if (sidebarBackdrop) sidebarBackdrop.hidden = true;

setView('overview');
window.scrollTo({ top: 0, behavior: 'auto' });
applyInboxFilter('all');
applyAppointmentYear('2026');
renderConversation(state.activeThreadId);
updateCarePlanSummary();
selectReport(state.activeReportId);

wireToastButton('.workspace-switcher .icon-button', 'Account switching is not connected in this demo.');
wireToastButton('.sidebar-user .icon-button', 'More account options are not connected yet.');
wireToastButton('.inbox-toolbar .icon-button', 'Inbox actions are not connected yet.');
wireToastButton('.conversation-header .icon-button', 'Conversation options are not connected yet.');
wireToastButton('.more-button', 'Appointment options are not connected yet.');
wireToastButton('.attach-button', 'Attachment upload is not connected in this demo.', { preventDefault: true });
