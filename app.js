// ─── Subscription ───
let subActive = false;
const TRIAL_DAYS = 90;
const OFFLINE_GRACE_DAYS = 7;

function getInstallDate() {
  let d = load('install_date', null);
  if (!d) { d = fmtDate(new Date()); save('install_date', d); }
  return d;
}

function daysBetween(a, b) {
  return Math.floor((new Date(b+'T00:00:00') - new Date(a+'T00:00:00')) / 86400000);
}

function isTrialActive() {
  const install = load('install_date', null);
  if (!install) return true;
  return daysBetween(install, fmtDate(new Date())) < TRIAL_DAYS;
}

function trialDaysLeft() {
  const install = load('install_date', null);
  if (!install) return TRIAL_DAYS;
  return Math.max(0, TRIAL_DAYS - daysBetween(install, fmtDate(new Date())));
}

async function initSubscription() {
  getInstallDate();
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.configure({ apiKey: 'YOUR_REVENUECAT_API_KEY' });
    await checkSubscription();
  } catch (e) {
    // 플러그인 로드 실패 (웹 브라우저 등) → 로컬 체험 모드로 폴백
    subActive = isTrialActive();
    updateSubUI();
  }
}

async function checkSubscription() {
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    const { customerInfo } = await Purchases.getCustomerInfo();
    const entitlements = customerInfo.entitlements.active;
    subActive = !!entitlements['premium'];
    save('sub_status', subActive ? 'active' : 'expired');
    save('sub_cache_date', fmtDate(new Date()));
  } catch (e) {
    // 오프라인 → 캐시 확인
    const cached = load('sub_status', null);
    const cacheDate = load('sub_cache_date', null);
    if (cached === 'active' && cacheDate && daysBetween(cacheDate, fmtDate(new Date())) <= OFFLINE_GRACE_DAYS) {
      subActive = true;
    } else {
      subActive = isTrialActive();
    }
  }
  updateSubUI();
}

function updateSubUI() {
  const banner = $('trial-banner');
  if (!banner) return;
  if (subActive && !isTrialActive()) {
    // 유료 구독 중 → 배너 숨김
    banner.classList.add('hidden');
  } else if (isTrialActive()) {
    const left = trialDaysLeft();
    $('trial-days-left').textContent = left;
    banner.classList.remove('hidden');
    if (left <= 7) banner.classList.add('trial-urgent');
    else banner.classList.remove('trial-urgent');
  } else {
    banner.classList.add('hidden');
  }
}

function canUseApp() {
  return subActive || isTrialActive();
}

function showPaywall() {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.bottom-nav button').forEach(b => b.classList.remove('active'));
  $('page-paywall').classList.add('active');
  $('paywall-days-info').textContent = isTrialActive()
    ? `무료 체험 ${trialDaysLeft()}일 남음`
    : '무료 체험이 종료되었습니다';
}

async function purchasePackage(pkgType) {
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    const { offerings } = await Purchases.getOfferings();
    const pkg = pkgType === 'annual'
      ? offerings.current?.annual
      : offerings.current?.monthly;
    if (!pkg) { alert('구독 상품을 불러올 수 없습니다. 잠시 후 다시 시도해주세요.'); return; }
    await Purchases.purchasePackage({ aPackage: pkg });
    await checkSubscription();
    if (subActive) showPage('page-summary');
  } catch (e) {
    if (e.code !== 'PURCHASE_CANCELLED_ERROR') {
      alert('결제 중 오류가 발생했습니다. 다시 시도해주세요.');
    }
  }
}

async function restorePurchases() {
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.restorePurchases();
    await checkSubscription();
    if (subActive) { alert('구매가 복원되었습니다!'); showPage('page-summary'); }
    else alert('복원할 구매 내역이 없습니다.');
  } catch (e) {
    alert('복원 중 오류가 발생했습니다. 네트워크 연결을 확인해주세요.');
  }
}

// ─── Helpers ───
const $ = id => document.getElementById(id);
function load(key, fb) { try { return JSON.parse(localStorage.getItem(key)) || fb; } catch { return fb; } }
function save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
function esc(s) { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }
function num(n) { return (n || 0).toLocaleString('ko-KR'); }
function parseKoreanDate(s) { const m = (s||'').match(/(\d+)년\s*(\d+)월\s*(\d+)일/); return m ? `${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}` : ''; }
function fmtDate(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function dateNow() { const n = new Date(); return { str: `${n.getFullYear()}년 ${n.getMonth()+1}월 ${n.getDate()}일`, key: fmtDate(n) }; }
function downloadBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); }
function html2img(el) { return html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#fff', logging: false }); }
function numVal(id) { return parseInt(String($(id)?.value||'').replace(/,/g,''))||0; }
function balClass(bal) { return bal > 0 ? 'bal-positive' : 'bal-negative'; }
function custAddr(c) { return [c.address, c.addressDetail].filter(Boolean).join(' ') || ''; }
function custSearchItem(c) { return { value:c.id, label:c.name, sub:c.address||'', searchText:c.name+' '+(c.address||'') }; }
function custObj(c) { return { name:c.name, biznum:c.biznum||'', contact:c.contact||'', address:custAddr(c), phone:c.phone||'' }; }
function openAddrSearch(targetId, detailId) {
  new daum.Postcode({ oncomplete(data) {
    $(targetId).value = data.roadAddress || data.jibunAddress;
    if (detailId) $(detailId).focus();
  }}).open();
}
function renderItemsTable(items) {
  if (!items.length) return '';
  return `<table class="invoice-table"><thead><tr><th>품목</th><th>수량</th><th>단가</th><th>금액</th></tr></thead><tbody>
    ${items.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${num(i.price)}</td><td>${num(i.qty*i.price)}</td></tr>`).join('')}
  </tbody></table>`;
}
function renderPaymentBadge(amount, mt) {
  if (!amount) return '';
  return `<div class="payment-badge" style="margin:${mt?'8':'0'}px 0"><div class="flex-between">
    <span class="payment-badge-label">수금</span><span class="payment-badge-amount">${num(amount)}원</span>
  </div></div>`;
}

// ─── Input Formatters ───
const FORMATTERS = {
  'num-fmt'(el) { const raw=el.value.replace(/[^0-9]/g,''); el.value=raw?parseInt(raw).toLocaleString('ko-KR'):''; },
  'biz-fmt'(el) { const raw=el.value.replace(/[^0-9]/g,'').slice(0,10); if(raw.length<=3)el.value=raw;else if(raw.length<=5)el.value=raw.slice(0,3)+'-'+raw.slice(3);else el.value=raw.slice(0,3)+'-'+raw.slice(3,5)+'-'+raw.slice(5); },
  'phone-fmt'(el) {
    const raw=el.value.replace(/[^0-9]/g,'').slice(0,11);
    if(raw.startsWith('02')){if(raw.length<=2)el.value=raw;else if(raw.length<=5)el.value=raw.slice(0,2)+'-'+raw.slice(2);else if(raw.length<=9)el.value=raw.slice(0,2)+'-'+raw.slice(2,raw.length-4)+'-'+raw.slice(raw.length-4);else el.value=raw.slice(0,2)+'-'+raw.slice(2,6)+'-'+raw.slice(6);}
    else{if(raw.length<=3)el.value=raw;else if(raw.length<=7)el.value=raw.slice(0,3)+'-'+raw.slice(3);else if(raw.length<=10)el.value=raw.slice(0,3)+'-'+raw.slice(3,raw.length-4)+'-'+raw.slice(raw.length-4);else el.value=raw.slice(0,3)+'-'+raw.slice(3,7)+'-'+raw.slice(7);}
  }
};

// ─── Collapsible ───
function toggleCollapse(listId, arrowId) {
  const list = $(listId), arrow = $(arrowId);
  const hidden = list.classList.toggle('hidden');
  arrow.classList.toggle('collapsed', hidden);
}

// ─── Constants ───
const WEEK_DAYS = ['일','월','화','수','목','금','토'];
const todayStr = () => fmtDate(new Date());

// ─── Calendar Modal ───
const cal = { target: null, year: 0, month: 0, callback: null };

function openCalModal(targetId, cb) {
  cal.target = targetId;
  cal.callback = cb || null;
  const d = $(targetId)?.value ? new Date($(targetId).value+'T00:00:00') : new Date();
  cal.year = d.getFullYear(); cal.month = d.getMonth();
  renderCalGrid();
  $('cal-modal').classList.remove('hidden');
}

function closeCalModal() { $('cal-modal').classList.add('hidden'); }

function calMove(offset) {
  cal.month += offset;
  if (cal.month < 0) { cal.month = 11; cal.year--; }
  if (cal.month > 11) { cal.month = 0; cal.year++; }
  renderCalGrid();
}

function calToday() { calSelect(todayStr()); }

function calSelect(dateStr) {
  if (cal.target) {
    $(cal.target).value = dateStr;
    $(cal.target).dispatchEvent(new Event('change'));
  }
  if (cal.callback) cal.callback(dateStr);
  closeCalModal();
}

function renderCalGrid() {
  $('cal-title').textContent = `${cal.year}년 ${cal.month+1}월`;
  const grid = $('cal-grid'), today = todayStr();
  const selected = cal.target ? $(cal.target)?.value : '';
  const first = new Date(cal.year, cal.month, 1);
  const lastDay = new Date(cal.year, cal.month+1, 0).getDate();
  const startDow = first.getDay();

  let html = WEEK_DAYS.map((d,i) => `<div class="cal-hdr" style="color:${i===0?'var(--danger)':i===6?'var(--primary)':'var(--text-hint)'}">${d}</div>`).join('');
  for (let i = 0; i < startDow; i++) html += '<div></div>';
  for (let d = 1; d <= lastDay; d++) {
    const ds = `${cal.year}-${String(cal.month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dow = (startDow + d - 1) % 7;
    const cls = ds===selected?'cal-sel':ds===today?'cal-today':'';
    const color = dow===0?'var(--danger)':dow===6?'var(--primary)':'var(--text)';
    html += `<div onclick="calSelect('${ds}')" class="cal-day ${cls}" style="color:${cls==='cal-sel'?'#fff':color}">${d}</div>`;
  }
  grid.innerHTML = html;
}

// ─── Visit Cycle ───
function renderVisitDetail(type, value) {
  const ct = $('cf-visit-detail');
  if (!type) { ct.innerHTML = ''; return; }
  const s = 'width:100%;padding:6px;font-size:13px;border:1px solid #ddd;border-radius:6px;margin:0';
  const days = ['월','화','수','목','금','토','일'];
  if (type === 'weekly' || type === 'biweekly') {
    ct.innerHTML = `<select id="cf-visit-value" class="cf-info" style="${s}">
      ${days.map(d => `<option value="${d}"${value===d?' selected':''}>${d}요일</option>`).join('')}
    </select>`;
  } else if (type === 'monthly') {
    ct.innerHTML = `<select id="cf-visit-value" class="cf-info" style="${s}">
      ${Array.from({length:31},(_,i)=>i+1).map(d => `<option value="${d}"${value==d?' selected':''}>${d}일</option>`).join('')}
      <option value="말일"${value==='말일'?' selected':''}>말일</option>
    </select>`;
  }
  // 수정 모드가 아니면 새로 생성된 요소도 비활성화
  if (editingId && $('cf-save')?.classList.contains('hidden')) {
    const vv = $('cf-visit-value'); if (vv) vv.disabled = true;
  }
}

// ─── Searchable Select ───
function initSearchableSelect(inputId, hiddenId, dropdownId, placeholder, onSelect) {
  const inp = $(inputId), hid = $(hiddenId), dd = $(dropdownId);
  let items = [], isOpen = false, highlightIdx = -1;

  function open() { dd.classList.remove('hidden'); isOpen = true; highlightIdx = -1; }
  function close() { dd.classList.add('hidden'); isOpen = false; highlightIdx = -1; }

  function selectItem(el) {
    const v = el.dataset.value;
    hid.value = v;
    inp.value = v ? (el.dataset.label || el.textContent) : '';
    close();
    if (onSelect) onSelect(v);
  }

  let cachedEls = [];
  function updateHighlight() {
    cachedEls.forEach((el, i) => el.classList.toggle('highlight', i === highlightIdx));
    if (highlightIdx >= 0 && cachedEls[highlightIdx]) cachedEls[highlightIdx].scrollIntoView({ block:'nearest' });
  }

  function render(filter) {
    const q = (filter||'').toLowerCase();
    const filtered = items.filter(it => it.value && (!q || (it.searchText||it.label).toLowerCase().includes(q)));
    highlightIdx = -1;
    if (!filtered.length) { dd.innerHTML = '<div class="ss-empty">검색 결과 없음</div>'; cachedEls = []; return; }
    dd.innerHTML = filtered.map(it =>
      `<div class="ss-item${it.value===hid.value?' active':''}" data-value="${esc(it.value)}" data-label="${esc(it.label)}">${esc(it.label)}${it.sub?`<span class="ss-sub">${esc(it.sub)}</span>`:''}</div>`
    ).join('');
    cachedEls = [...dd.querySelectorAll('.ss-item')];
  }

  // 이벤트 위임: 클릭 리스너를 dd에 한 번만 등록
  dd.addEventListener('click', e => {
    const el = e.target.closest('.ss-item');
    if (el) { e.stopPropagation(); selectItem(el); }
  });

  inp.addEventListener('keydown', e => {
    if (!isOpen || !cachedEls.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlightIdx = highlightIdx < cachedEls.length - 1 ? highlightIdx + 1 : 0;
      updateHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlightIdx = highlightIdx > 0 ? highlightIdx - 1 : cachedEls.length - 1;
      updateHighlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightIdx >= 0 && cachedEls[highlightIdx]) selectItem(cachedEls[highlightIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  inp.addEventListener('focus', () => { inp.select(); open(); render(inp.value === (items.find(i=>i.value===hid.value)||{}).label ? '' : inp.value); });
  inp.addEventListener('input', () => { hid.value = ''; open(); render(inp.value); });
  inp.addEventListener('blur', () => {
    setTimeout(() => {
      close();
      if (!hid.value) { inp.value = ''; if (onSelect) onSelect(''); }
    }, 200);
  });

  return {
    setItems(newItems) { items = newItems; },
    setValue(val) {
      hid.value = val;
      const found = items.find(i => i.value === val);
      inp.value = found ? found.label : '';
    },
    getValue() { return hid.value; }
  };
}

// ─── State ───
let customers = load('customers', []);
let products = load('products', [{ id:'p1', name:'생수 2L', defaultPrice:1000 }, { id:'p2', name:'생수 500ml', defaultPrice:500 }]);
let settings = load('settings', { companyName:'', ceoName:'', bizNumber:'', address:'', phone:'', stamp:null });
let invoices = load('invoices', []);
let payments = load('payments', []);
let editingId = null, deliveryQtys = {}, currentInvoiceId = null, lastSelectedCustomerId = null, editingInvoiceId = null;
let ssDelCustomer = null, ssInvCustomer = null;
const sig = { ctx: null, drawing: false, landscape: false };
const filters = { from: '', to: '', customer: '' };
let selectedInvoiceIds = new Set();

// ─── Data helpers ───
const ALL_KEYS = ['settings','customers','products','invoices','payments'];
function saveAll() { ALL_KEYS.forEach(k => save(k, eval(k))); }
function restoreData(data) {
  settings = data.settings || settings;
  customers = data.customers || [];
  products = data.products || [];
  invoices = data.invoices || [];
  payments = data.payments || [];
  migrateData();
  saveAll();
  loadSettings(); renderCustomerList(); renderInvoiceList();
}
function getSnapshot() { return { version:2, settings, customers, products, invoices, payments }; }

// 데이터 마이그레이션 — 누락 필드 보정
function migrateData() {
  let changed = false;
  invoices.forEach(inv => {
    // dateKey 없으면 date에서 파싱
    if (!inv.dateKey) { inv.dateKey = parseKoreanDate(inv.date); changed = true; }
    // customerId 없으면 customer.name으로 매칭
    if (!inv.customerId) {
      const c = customers.find(x => x.name === inv.customer.name);
      if (c) { inv.customerId = c.id; changed = true; }
    }
  });
  // payment에 dateKey 없는 경우 보정
  payments.forEach(p => {
    if (!p.dateKey && p.date) { p.dateKey = parseKoreanDate(p.date); changed = true; }
  });
  if (changed) { save('invoices', invoices); save('payments', payments); }
}

function getInvDateKey(inv) { return inv.dateKey; }

function filterInvoices() {
  return invoices.filter(inv => {
    if (filters.customer && inv.customer.name !== filters.customer) return false;
    const dk = getInvDateKey(inv);
    if (filters.from && dk < filters.from) return false;
    if (filters.to && dk > filters.to) return false;
    return true;
  }).sort((a, b) => (b.dateKey || '').localeCompare(a.dateKey || ''));
}

// 업체별 수금 합계 (customerId 기준)
function getPaymentsByCustomer(custId) { return payments.filter(p => p.customerId === custId); }
function getPaymentsByCustomerDate(custId, dateKey) { return payments.filter(p => p.customerId === custId && p.dateKey === dateKey); }

// ─── Dummy Data ───
function initDummyData() {
  if (load('dummyInit', false)) return;
  if (!settings.companyName) {
    settings = { companyName:'청수 생수 유통', ceoName:'김청수', bizNumber:'123-45-67890', address:'경기도 광명시 철산동 123번지', phone:'02-1234-5678', stamp:null };
    save('settings', settings);
  }
  if (!customers.length) {
    customers = [
      { id:'c1', name:'광명 마트', contact:'김철수', phone:'010-1111-2222', type:'business', biznum:'135-23-45678', address:'경기도 광명시 광명동 456번지', customPrices:{} },
      { id:'c2', name:'하안 편의점', contact:'이영희', phone:'010-3333-4444', type:'business', biznum:'246-81-01234', address:'경기도 광명시 하안동 789번지', customPrices:{p1:950} },
      { id:'c3', name:'철산 카페', contact:'박지민', phone:'010-5555-6666', type:'individual', biznum:'', address:'경기도 광명시 철산동 321번지', customPrices:{} }
    ];
    save('customers', customers);
  }
  if (!invoices.length) {
    const sup = { companyName:'청수 생수 유통', ceoName:'김청수', bizNumber:'123-45-67890', address:'경기도 광명시 철산동 123번지', phone:'02-1234-5678', stamp:null };
    invoices = [
      { id:'inv1', date:'2026년 3월 20일', dateKey:'2026-03-20', customerId:'c1', supplier:sup, customer:{ name:'광명 마트', biznum:'135-23-45678', contact:'김철수', address:'경기도 광명시 광명동 456번지', phone:'010-1111-2222' }, items:[{name:'생수 2L',qty:50,price:1000},{name:'생수 500ml',qty:100,price:500}], total:100000, supply:90909, tax:9091, payment:0, signature:null },
      { id:'inv2', date:'2026년 3월 21일', dateKey:'2026-03-21', customerId:'c2', supplier:sup, customer:{ name:'하안 편의점', biznum:'246-81-01234', contact:'이영희', address:'경기도 광명시 하안동 789번지', phone:'010-3333-4444' }, items:[{name:'생수 2L',qty:30,price:950}], total:28500, supply:25909, tax:2591, payment:0, signature:null },
      { id:'inv3', date:'2026년 3월 22일', dateKey:'2026-03-22', customerId:'c3', supplier:sup, customer:{ name:'철산 카페', biznum:'357-90-12345', contact:'박지민', address:'경기도 광명시 철산동 321번지', phone:'010-5555-6666' }, items:[{name:'생수 500ml',qty:200,price:500}], total:100000, supply:90909, tax:9091, payment:0, signature:null },
      { id:'inv4', date:'2026년 3월 24일', dateKey:'2026-03-24', customerId:'c1', supplier:sup, customer:{ name:'광명 마트', biznum:'135-23-45678', contact:'김철수', address:'경기도 광명시 광명동 456번지', phone:'010-1111-2222' }, items:[{name:'생수 2L',qty:40,price:1000},{name:'생수 500ml',qty:60,price:500}], total:70000, supply:63636, tax:6364, payment:0, signature:null }
    ];
    save('invoices', invoices);
  }
  save('dummyInit', true);
}

// ─── Navigation ───
let navHistory = [];
let currentPage = null;

function showPage(id, skipHistory) {
  // 구독/체험 만료 시 Paywall 표시 (Paywall 자체는 허용)
  if (!canUseApp() && id !== 'page-paywall') { showPaywall(); return; }
  if (currentPage && currentPage !== id && !skipHistory) { navHistory.push(currentPage); if (navHistory.length > 20) navHistory.shift(); }
  // 탭 전환 시 수정 모드 종료
  resetEditModes();
  currentPage = id;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.bottom-nav button').forEach(b => b.classList.remove('active'));
  $(id).classList.add('active');
  document.querySelector(`[data-page="${id}"]`)?.classList.add('active');
  ({ 'page-summary': renderSummaryPage, 'page-delivery': renderDeliveryPage, 'page-customers': renderCustomerList, 'page-settings': loadSettings, 'page-invoice': showInvoiceListView })[id]?.();
}

function resetEditModes() {
  if ($('btn-save-settings') && !$('btn-save-settings').classList.contains('hidden')) toggleSettingsEdit(false);
  if ($('cf-save') && !$('cf-save').classList.contains('hidden') && editingId) cancelCustomerEdit();
  returnToSummary = false;
}

function goBack() {
  if (navHistory.length) showPage(navHistory.pop(), true);
  else showPage('page-summary', true);
}

// ─── Products ───
function renderProductList() {
  const list = $('product-list');
  if (!products.length) { list.innerHTML = '<div class="empty">등록된 제품이 없습니다</div>'; return; }
  list.innerHTML = products.map(p => `
    <div class="customer-item" onclick="editProduct('${p.id}')" style="cursor:pointer"><div style="flex:1"><div class="customer-name">${esc(p.name)}</div><div class="customer-detail">기본 단가: ${num(p.defaultPrice)}원</div></div></div>
  `).join('');
}
function showProductForm(p) { $('pf-name').value=p?p.name:''; $('pf-price').value=p?num(p.defaultPrice):''; $('product-form').classList.remove('hidden'); $('pf-title').textContent=p?'제품 수정':'제품 추가'; editingId=p?p.id:null; if(p)$('pf-delete').classList.remove('hidden');else $('pf-delete').classList.add('hidden'); }
function hideProductForm() { $('product-form').classList.add('hidden'); editingId = null; }
function saveProduct() {
  const name = $('pf-name').value.trim(), price = numVal('pf-price');
  if (!name) { alert('제품명을 입력하세요'); return; }
  if (editingId) { const i = products.findIndex(p=>p.id===editingId); if(i>=0) products[i] = {...products[i], name, defaultPrice:price}; }
  else products.push({ id:'p'+Date.now(), name, defaultPrice:price });
  save('products', products); hideProductForm(); renderProductList();
}
function editProduct(id) { const p = products.find(x=>x.id===id); if(p) showProductForm(p); }
function deleteProduct(id) { if(!confirm('제품을 삭제하시겠습니까?')) return; products = products.filter(p=>p.id!==id); save('products',products); hideProductForm(); renderProductList(); }

// ─── Customers ───
function getCustomerBalance(custId) {
  const c = customers.find(x => x.id === custId);
  if (!c) return 0;
  const totalInv = invoices.filter(i => i.customerId === custId).reduce((s, i) => s + i.total, 0);
  const totalPay = getPaymentsByCustomer(custId).reduce((s, p) => s + p.amount, 0);
  return (c.carryOver || 0) + totalInv - totalPay;
}

function renderCustomerList() {
  const list = $('customer-list');
  if (!customers.length) { list.innerHTML = '<div class="empty">등록된 업체가 없습니다</div>'; return; }
  const q = ($('cust-search-input')?.value||'').trim().toLowerCase();
  const filtered = q ? customers.filter(c => (c.name||'').toLowerCase().includes(q) || (c.address||'').toLowerCase().includes(q) || (c.phone||'').includes(q)) : customers;
  if (!filtered.length) { list.innerHTML = '<div class="empty">검색 결과가 없습니다</div>'; return; }
  let totalBal = 0;
  list.innerHTML = `<table class="cust-list-table"><thead><tr><th>업체명</th><th>잔액</th><th>전화번호</th></tr></thead><tbody>
    ${filtered.map(c => {
      const isBiz = (c.type||'business')==='business', bal = getCustomerBalance(c.id); totalBal += bal;
      return `<tr onclick="editCustomer('${c.id}')" style="cursor:pointer"><td class="cust-td-name">${esc(c.name)} <span class="cust-type-badge" style="background:${isBiz?'#e3f2fd':'#f3e5f5'};color:${isBiz?'#1565c0':'#6a1b9a'}">${isBiz?'사업자':'개인'}</span>${c.coolerCount>0?` <span title="냉온수기 ${c.coolerCount}대" style="font-size:12px">❄${c.coolerCount}</span>`:''}</td>
      <td style="text-align:right;font-size:12px;font-weight:600;color:${bal>0?'var(--danger)':'var(--success)'};white-space:nowrap">${num(bal)}원</td>
      <td class="cust-td-sub">${esc(c.phone||'-')}</td></tr>`;
    }).join('')}
    </tbody><tfoot><tr><td style="text-align:right;font-weight:700;font-size:12px">${q?'미수금':'전체 미수금'}</td><td style="text-align:right;font-weight:700;font-size:13px;color:${totalBal>0?'#e53935':'#43a047'}">${num(totalBal)}원</td><td></td></tr></tfoot></table>
    <div style="text-align:right;font-size:12px;color:#888;padding:8px 0">총 ${filtered.length}개 업체</div>`;
}

function showCustomerForm(c) {
  $('cf-name').value = c?c.name:''; $('cf-contact').value = c?c.contact:''; $('cf-phone').value = c?c.phone:'';
  $('cf-email').value = c?(c.email||''):''; $('cf-biznum').value = c?(c.biznum||''):'';
  $('cf-address').value = c?c.address:''; $('cf-address-detail').value = c?(c.addressDetail||''):'';
  $('cf-carry').value = c&&c.carryOver?num(c.carryOver):'';
  const cp = c?.customPrices || {};
  $('cf-cooler').value = c?(c.coolerCount||''):'';
  $('cf-cooler-date').value = c?(c.coolerDate||''):'';
  $('cf-visit-type').value = c?(c.visitType||''):'';
  renderVisitDetail(c?.visitType||'', c?.visitValue||'');
  $('cf-prices').innerHTML = `<table class="cf-price-table"><thead><tr><th>항목</th><th>기본 단가</th><th>설정값</th></tr></thead><tbody>
    ${products.map(p => `<tr><td style="font-weight:600">${esc(p.name)}</td><td style="text-align:center;color:#888">${num(p.defaultPrice)}원</td><td><input type="text" inputmode="numeric" class="num-fmt cf-info" id="cfp-${p.id}" placeholder="${num(p.defaultPrice)}" value="${cp[p.id]!==undefined?num(cp[p.id]):''}" style="width:100%;padding:6px;font-size:13px;border:1px solid #ddd;border-radius:6px;text-align:right;margin:0"></td></tr>`).join('')}
    </tbody></table>`;
  toggleCustomerView(true);
  $('cf-title').textContent = c?'업체 수정':'업체 등록'; editingId = c?c.id:null;
  const isEdit = !!c;
  $('cf-delete').classList.toggle('hidden', !isEdit);
  // 수정 모드: 기본정보 비활성 + 수정 버튼 표시, 신규: 바로 입력 가능 + 저장 버튼
  toggleCustomerInfoEdit(!isEdit);
}
function hideCustomerForm() { toggleCustomerView(false); editingId = null; }

function toggleCustomerInfoEdit(editable) {
  document.querySelectorAll('.cf-info').forEach(el => el.disabled = !editable);
  $('btn-search-addr').disabled = !editable;
  $('btn-search-addr').style.opacity = editable ? '1' : '0.4';
  $('cf-edit-btn').classList.toggle('hidden', editable);
  $('cf-save').classList.toggle('hidden', !editable);
  if (editingId) {
    $('cf-delete').classList.toggle('hidden', editable);
    $('cf-cancel-btn').classList.toggle('hidden', !editable);
  }
}

function cancelCustomerEdit() {
  // 원본 데이터로 폼 복원
  if (editingId) {
    const c = customers.find(x => x.id === editingId);
    if (c) { showCustomerForm(c); return; }
  }
  toggleCustomerInfoEdit(false);
}
function toggleCustomerView(showForm) {
  $('customer-form').classList.toggle('hidden', !showForm);
  ['customer-list','cust-header-title','cust-header-btn','cust-search-card'].forEach(id => $(id).classList.toggle('hidden', showForm));
}
function saveCustomer() {
  const name=$('cf-name').value.trim(), contact=$('cf-contact').value.trim(), phone=$('cf-phone').value.trim();
  const email=$('cf-email').value.trim(), biznum=$('cf-biznum').value.trim(), type=biznum?'business':'individual';
  const coolerCount=parseInt($('cf-cooler').value)||0, coolerDate=$('cf-cooler-date').value||'', carryOver=numVal('cf-carry');
  const address=$('cf-address').value.trim(), addressDetail=$('cf-address-detail').value.trim();
  const visitType=$('cf-visit-type').value, visitValueEl=$('cf-visit-value'), visitValue=visitValueEl?visitValueEl.value:'';
  if(!name){alert('업체명을 입력하세요');return;}
  const customPrices = {};
  products.forEach(p => { const v=$(`cfp-${p.id}`); if(v&&v.value.trim()!=='') customPrices[p.id]=parseInt(v.value.replace(/,/g,''))||0; });
  const data = { name,contact,phone,email,type,biznum,coolerCount,coolerDate,carryOver,address,addressDetail,customPrices,visitType,visitValue };
  if(editingId){const i=customers.findIndex(c=>c.id===editingId);if(i>=0)customers[i]={...customers[i],...data};}
  else customers.push({id:Date.now().toString(),...data});
  save('customers',customers); hideCustomerForm(); renderCustomerList();
}
function editCustomer(id) { const c=customers.find(x=>x.id===id); if(c) showCustomerForm(c); }
function deleteCustomer(id) { if(!confirm('삭제하시겠습니까?'))return; customers=customers.filter(c=>c.id!==id); save('customers',customers); hideCustomerForm(); renderCustomerList(); }

// ─── Delivery ───
function getPrice(p, c) { return c?.customPrices?.[p.id] ?? p.defaultPrice; }

function resetDeliveryAndGoSummary() {
  deliveryQtys = {};
  lastSelectedCustomerId = null;
  editingInvoiceId = null;
  $('del-customer').value = '';
  $('del-customer-input').value = '';
  $('del-payment').value = '';
  $('del-date').value = todayStr();
  $('btn-cancel-edit').classList.add('hidden');
  $('btn-create-invoice').textContent = '거래명세표 작성';
  showPage('page-summary');
}

function renderDeliveryPage() {
  // 날짜 기본값 오늘
  const dd = $('del-date'); if (!dd.value) dd.value = fmtDate(new Date());
  const prev = $('del-customer').value || lastSelectedCustomerId || '';
  ssDelCustomer.setItems([{value:'', label:'-- 업체 검색 --'}, ...customers.map(custSearchItem)]);
  ssDelCustomer.setValue(prev);
  const ct = $('del-products');
  if (!products.length) { ct.innerHTML = '<div class="empty" style="padding:12px">제품이 없습니다. 설정에서 추가하세요.</div>'; }
  else ct.innerHTML = products.map(p => {
    const qty = deliveryQtys[p.id]||0, subtotal = qty * p.defaultPrice;
    return `<div class="qty-row"><div class="qty-info"><div class="qty-label">${esc(p.name)}</div><div class="qty-price" id="dprice-${p.id}">${num(p.defaultPrice)}원</div></div><div class="qty-subtotal" id="dsub-${p.id}">${subtotal?num(subtotal)+'원':''}</div><div class="qty-control"><button onclick="changeQty('${p.id}',-1)">−</button><span class="qty-value" id="dqty-${p.id}">${qty}</span><button onclick="changeQty('${p.id}',1)">+</button></div></div>`;
  }).join('');
  onCustomerChange();
  renderTodayInvoices();
}

function renderInvoiceCard(listId, titleId, dateKey, titlePrefix) {
  const list = $(listId);
  const dayInvs = invoices.filter(i => i.dateKey === dateKey);
  const totalAmt = dayInvs.reduce((s, i) => s + i.total, 0);
  const totalPay = dayInvs.reduce((s, i) => s + (i.payment || 0), 0);
  $(titleId).textContent = `📄 ${titlePrefix} (${dayInvs.length})`;
  if (!dayInvs.length) { list.innerHTML = '<div class="empty" style="padding:12px 0">명세표 없음</div>'; return; }
  list.innerHTML = dayInvs.map(inv =>
    `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-light);cursor:pointer" onclick="showInvoiceDetail('${inv.id}')">
      <div><div style="font-weight:600;font-size:14px">${esc(inv.customer.name)}</div>
      <div style="font-size:12px;color:var(--text-hint)">${inv.total>0?num(inv.total)+'원':''}${inv.payment?' · 수금 '+num(inv.payment)+'원':''}</div></div>
      <span style="font-size:12px;color:var(--text-hint)">${inv.signature?'✔':''}</span>
    </div>`
  ).join('') +
  `<div style="display:flex;justify-content:flex-end;gap:12px;padding:8px 0;font-size:13px;font-weight:700">
    <span>매출 ${num(totalAmt)}원</span>
    ${totalPay>0?`<span style="color:var(--success)">수금 ${num(totalPay)}원</span>`:''}
  </div>`;
}

function renderTodayInvoices() { renderInvoiceCard('del-today-invoice-list', 'del-today-invoice-title', todayStr(), '오늘 명세표'); }

function renderSummaryPage() {
  if (!$('del-date').value) $('del-date').value = todayStr();
  refreshDayAlerts();
}

function refreshDayAlerts() { updateDayLabel(); renderVisitAlerts(); renderSummaryInvoices(); renderCallLogAlerts(); }

function updateDayLabel() {
  const d = $('del-date').value;
  if (!d) return;
  const [y,m,dd] = d.split('-');
  const date = new Date(+y, +m-1, +dd);
  const today = todayStr(), now = Date.now();
  const label = d === today ? '오늘' : d === fmtDate(new Date(now-86400000)) ? '어제' : d === fmtDate(new Date(now+86400000)) ? '내일' : '';
  $('del-day-label').textContent = `${+m}월 ${+dd}일 (${WEEK_DAYS[date.getDay()]})${label?' · '+label:''}`;
}

function moveDay(offset) {
  const d = $('del-date');
  const cur = d.value ? new Date(d.value+'T00:00:00') : new Date();
  cur.setDate(cur.getDate() + offset);
  d.value = fmtDate(cur);
  refreshDayAlerts();
}

function getSelectedDate() {
  const v = $('del-date')?.value;
  return v ? new Date(v+'T00:00:00') : new Date();
}

function getTodayVisitCustomers() {
  const now = getSelectedDate();
  const todayDay = WEEK_DAYS[now.getDay()];
  const todayDate = now.getDate();
  const isLastDay = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate() === todayDate;
  const weekNum = Math.ceil((now.getDate() + new Date(now.getFullYear(), now.getMonth(), 1).getDay()) / 7);

  return customers.filter(c => {
    if (!c.visitType) return false;
    if (c.visitType === 'weekly') return c.visitValue === todayDay;
    if (c.visitType === 'biweekly') return c.visitValue === todayDay && weekNum % 2 === 1;
    if (c.visitType === 'monthly') {
      if (c.visitValue === '말일') return isLastDay;
      return parseInt(c.visitValue) === todayDate;
    }
    return false;
  });
}

function getDateLabel() {
  const d = $('del-date')?.value;
  if (!d || d === todayStr()) return '오늘';
  const [y,m,dd] = d.split('-');
  return `${+m}/${+dd}`;
}

function hasInvoiceForDate(custId, dateKey) {
  return invoices.find(i => i.customerId === custId && i.dateKey === dateKey);
}

function renderVisitAlerts() {
  const list = $('del-visit-list');
  const visits = getTodayVisitCustomers();
  const dk = $('del-date')?.value || todayStr();
  const doneCount = visits.filter(c => hasInvoiceForDate(c.id, dk)).length;
  $('del-visit-title').textContent = `📋 ${getDateLabel()} 방문 예정 (${doneCount}/${visits.length})`;
  if (!visits.length) { list.innerHTML = '<div class="empty" style="padding:12px 0">방문 예정 업체 없음</div>'; return; }
  const dayLabel = {'weekly':'매주','biweekly':'격주','monthly':'매달'};
  list.innerHTML = visits.map(c => {
    const label = dayLabel[c.visitType]||'';
    const val = (c.visitType==='monthly' ? c.visitValue+'일' : c.visitValue+'요일');
    const inv = hasInvoiceForDate(c.id, dk);
    const done = !!inv;
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-light);cursor:pointer${done?';opacity:0.7':''}" onclick="${done?`showInvoiceDetail('${inv.id}')`:`selectVisitCustomer('${c.id}')`}">
      <div><div style="font-weight:600;font-size:14px">${done?'✅ ':''}${esc(c.name)}</div><div style="font-size:12px;color:var(--text-hint)">${label} ${val}${done?' · '+num(inv.total)+'원':''}</div></div>
      <span style="font-size:12px;color:${done?'var(--success)':'var(--primary)'};font-weight:600">${done?'완료':'선택 →'}</span>
    </div>`;
  }).join('');
}

function renderSummaryInvoices() {
  renderInvoiceCard('sum-invoice-list', 'sum-invoice-title', $('del-date')?.value || todayStr(), getDateLabel()+' 명세표');
}

let returnToSummary = false;

function selectVisitCustomer(id) {
  returnToSummary = true;
  $('del-date').value = $('del-date').value || todayStr();
  showPage('page-delivery');
  ssDelCustomer.setValue(id);
  onCustomerChange();
  window.scrollTo({top:0, behavior:'smooth'});
}

// ─── Call Log ───
function normalizePhone(p) { return (p||'').replace(/[^0-9]/g,''); }

function getContactsForDate(dateKey) {
  return new Promise(resolve => {
    let calls = [], sms = [];
    // Android 네이티브 (날짜 파라미터 전달)
    if (window.AndroidCallLog) {
      try { calls = JSON.parse(window.AndroidCallLog.getCallsByDate?.(dateKey) || window.AndroidCallLog.getTodayCalls() || '[]'); } catch(e) {}
    }
    if (window.AndroidSmsLog) {
      try { sms = JSON.parse(window.AndroidSmsLog.getSmsByDate?.(dateKey) || window.AndroidSmsLog.getTodaySms() || '[]'); } catch(e) {}
    }
    // 웹 브라우저: 더미 데이터 (오늘만)
    if (!calls.length && !window.AndroidCallLog && dateKey === todayStr()) {
      calls = [
        { number:'01011112222', type:2, time:'09:30' },
        { number:'01011112222', type:1, time:'10:15' },
        { number:'01033334444', type:1, time:'10:15' },
        { number:'01055556666', type:2, time:'14:20' }
      ];
    }
    if (!sms.length && !window.AndroidSmsLog && dateKey === todayStr()) {
      sms = [
        { number:'01011112222', type:1, time:'09:45' },
        { number:'01055556666', type:1, time:'11:00' },
        { number:'01055556666', type:2, time:'11:05' }
      ];
    }
    // 번호별 통합
    const map = {};
    calls.forEach(c => {
      const n = normalizePhone(c.number);
      if (!map[n]) map[n] = { calls:0, sms:0, lastTime:'' };
      map[n].calls++;
      if (c.time > map[n].lastTime) map[n].lastTime = c.time;
    });
    sms.forEach(s => {
      const n = normalizePhone(s.number);
      if (!map[n]) map[n] = { calls:0, sms:0, lastTime:'' };
      map[n].sms++;
      if (s.time > map[n].lastTime) map[n].lastTime = s.time;
    });
    resolve(map);
  });
}

function renderCallLogAlerts() {
  const list = $('del-calllog-list');
  const dk = $('del-date')?.value || todayStr();
  $('del-calllog-title').textContent = `📱 ${getDateLabel()} 연락 업체`;
  getContactsForDate(dk).then(contactMap => {
    const matched = customers.filter(c => contactMap[normalizePhone(c.phone)]);
    if (!matched.length) { list.innerHTML = '<div class="empty" style="padding:12px 0">매칭된 업체 없음</div>'; return; }
    const dk = $('del-date')?.value || todayStr();
    const doneCount = matched.filter(c => hasInvoiceForDate(c.id, dk)).length;
    $('del-calllog-title').textContent = `📱 ${getDateLabel()} 연락 업체 (${doneCount}/${matched.length})`;
    list.innerHTML = matched.map(c => {
      const info = contactMap[normalizePhone(c.phone)];
      const badges = [info.calls?`📞${info.calls}`:'', info.sms?`💬${info.sms}`:''].filter(Boolean).join(' ');
      const inv = hasInvoiceForDate(c.id, dk);
      const done = !!inv;
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-light);cursor:pointer${done?';opacity:0.7':''}" onclick="${done?`showInvoiceDetail('${inv.id}')`:`selectVisitCustomer('${c.id}')`}">
        <div><div style="font-weight:600;font-size:14px">${done?'✅ ':''}${esc(c.name)}</div>
        <div style="font-size:12px;color:var(--text-hint)">${badges} · ${info.lastTime}${done?' · '+num(inv.total)+'원':''}</div></div>
        <span style="font-size:12px;color:${done?'var(--success)':'var(--primary)'};font-weight:600">${done?'완료':'선택 →'}</span>
      </div>`;
    }).join('');
  });
}

function onCustomerChange() {
  const cid = $('del-customer').value, c = cid ? customers.find(x=>x.id===cid) : null;
  products.forEach(p => { const el=$(`dprice-${p.id}`); if(!el)return; const pr=getPrice(p,c),custom=c?.customPrices?.[p.id]!==undefined; el.textContent=num(pr)+'원'+(custom?' ★':''); el.style.color=custom?'#e65100':''; });
  updateDeliveryTotal(); updateDeliveryBalance();
}

function updateDeliveryBalance() {
  const cid = $('del-customer').value, card = $('del-balance-card'), bal$ = $('del-balance');
  if (!cid) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  const bal = getCustomerBalance(cid);
  bal$.textContent = num(bal)+'원'; bal$.style.color = bal>0?'var(--danger)':'var(--success)';
  $('del-payment').value = '';
}

function changeQty(pid, d) {
  if (!$('del-customer').value) { alert('업체를 먼저 선택하세요'); return; }
  deliveryQtys[pid] = Math.max(0,(deliveryQtys[pid]||0)+d);
  const el=$(`dqty-${pid}`); if(el) el.textContent=deliveryQtys[pid];
  const cid=$('del-customer').value, c=cid?customers.find(x=>x.id===cid):null, p=products.find(x=>x.id===pid);
  const sub=$(`dsub-${pid}`); if(sub&&p){ const st=deliveryQtys[pid]*getPrice(p,c); sub.textContent=st?num(st)+'원':''; }
  updateDeliveryTotal();
}

function updateDeliveryTotal() {
  const cid = $('del-customer').value, c = cid?customers.find(x=>x.id===cid):null;
  const total = products.reduce((s,p) => s+(deliveryQtys[p.id]||0)*getPrice(p,c), 0);
  $('del-total').textContent = `합계: ${num(total)}원`;
  updateActionButton();
}

function updateActionButton() {
  const btn = $('btn-create-invoice'), hasQty = products.some(p=>(deliveryQtys[p.id]||0)>0);
  const pay = numVal('del-payment');
  if (editingInvoiceId) { btn.textContent = '명세표 수정 저장'; return; }
  btn.textContent = hasQty && pay>0 ? '거래명세표 + 수금 처리' : pay>0 ? '수금 처리' : '거래명세표 작성';
}

function createInvoice() {
  const cid = $('del-customer').value;
  if (!cid) { alert('업체를 선택하세요'); return; }
  const hasQty = products.some(p=>(deliveryQtys[p.id]||0)>0), payVal = numVal('del-payment');
  if (!hasQty && payVal<=0) { alert('수량 또는 수금액을 입력하세요'); return; }
  const c = customers.find(x=>x.id===cid);
  const selDate = $('del-date').value || fmtDate(new Date());
  const [y,m,d] = selDate.split('-');
  const dateStr = `${y}년 ${parseInt(m)}월 ${parseInt(d)}일`, dateKey = selDate;

  // 수정 모드: 기존 명세표 업데이트
  if (editingInvoiceId) {
    const existInv = invoices.find(i=>i.id===editingInvoiceId);
    if (existInv) {
      // 수정 전 기존 수금 기록 삭제 후 다시 등록
      if (existInv.payment > 0) {
        payments = payments.filter(p => !(p.customerId===existInv.customerId && p.amount===existInv.payment && p.dateKey===existInv.dateKey));
        save('payments', payments);
      }
      if (payVal > 0) {
        payments.push({ id:'pay'+Date.now(), customerId:cid, customerName:c.name, amount:payVal, date:dateStr, dateKey });
        save('payments', payments);
      }
      const items = products.filter(p=>(deliveryQtys[p.id]||0)>0).map(p=>({name:p.name, qty:deliveryQtys[p.id], price:getPrice(p,c)}));
      const total = items.reduce((s,i)=>s+i.qty*i.price,0), supply = Math.round(total/1.1), tax = total-supply;
      existInv.date = dateStr; existInv.dateKey = dateKey; existInv.customerId = cid;
      existInv.supplier = {...settings};
      existInv.customer = { name:c.name, biznum:c.biznum||'', contact:c.contact||'', address:[c.address,c.addressDetail].filter(Boolean).join(' ')||'', phone:c.phone||'' };
      existInv.items = items; existInv.total = total; existInv.supply = supply; existInv.tax = tax;
      existInv.payment = payVal > 0 ? payVal : 0;
      save('invoices', invoices);
      const savedId = editingInvoiceId;
      editingInvoiceId = null; lastSelectedCustomerId=cid; deliveryQtys={}; $('del-payment').value='';
      $('btn-cancel-edit').classList.add('hidden');
      showInvoiceDetail(savedId);
      return;
    }
    editingInvoiceId = null;
  }

  if (payVal > 0) {
    payments.push({ id:'pay'+Date.now(), customerId:cid, customerName:c.name, amount:payVal, date:dateStr, dateKey });
    save('payments', payments);
  }
  if (hasQty) {
    const items = products.filter(p=>(deliveryQtys[p.id]||0)>0).map(p=>({name:p.name, qty:deliveryQtys[p.id], price:getPrice(p,c)}));
    const total = items.reduce((s,i)=>s+i.qty*i.price,0), supply = Math.round(total/1.1), tax = total-supply;
    const inv = { id:'inv'+Date.now(), date:dateStr, dateKey, customerId:cid, supplier:{...settings},
      customer:custObj(c),
      items, total, supply, tax, payment:payVal>0?payVal:0, signature:null };
    invoices.unshift(inv); save('invoices',invoices);
    lastSelectedCustomerId=cid; deliveryQtys={}; $('del-payment').value='';
    if (returnToSummary) { returnToSummary=false; showPage('page-summary'); }
    else showInvoiceDetail(inv.id);
  } else {
    const inv = { id:'inv'+Date.now(), date:dateStr, dateKey, customerId:cid, supplier:{...settings},
      customer:custObj(c),
      items:[], total:0, supply:0, tax:0, payment:payVal, signature:null };
    invoices.unshift(inv); save('invoices',invoices);
    lastSelectedCustomerId=cid; $('del-payment').value=''; deliveryQtys={};
    if (returnToSummary) { returnToSummary=false; showPage('page-summary'); }
    else showPage('page-invoice');
  }
}

// ─── Invoice List ───
let invoiceListInited = false;
function showInvoiceListView() {
  $('invoice-list-section').classList.remove('hidden');
  $('invoice-detail-section').classList.add('hidden');
  $('invoice-combined-section').classList.add('hidden');
  if (!invoiceListInited) { applyPeriodFilter('3months'); $('inv-filter-period').value = '3months'; invoiceListInited = true; }
  else renderInvoiceList();
}

function resetInvoiceFilter() {
  filters.from=''; filters.to=''; filters.customer='';
  const pp=$('inv-filter-period'); if(pp) pp.value='all';
  if(ssInvCustomer) ssInvCustomer.setValue('');
  ['inv-filter-from','inv-filter-to'].forEach(id => { const e=$(id); if(e) e.value=''; });
  renderInvoiceList();
}

const PERIOD_MAP = {
  all:   ()=>['',''],
  today: ()=>{ const t=fmtDate(new Date()); return [t,t]; },
  yesterday: ()=>{ const d=new Date(); d.setDate(d.getDate()-1); const t=fmtDate(d); return [t,t]; },
  week:  ()=>{ const d=new Date(); d.setDate(d.getDate()-6); return [fmtDate(d),fmtDate(new Date())]; },
  month: ()=>{ const d=new Date(); d.setMonth(d.getMonth()-1); return [fmtDate(d),fmtDate(new Date())]; },
  'last-month': ()=>{ const n=new Date(); return [fmtDate(new Date(n.getFullYear(),n.getMonth()-1,1)), fmtDate(new Date(n.getFullYear(),n.getMonth(),0))]; },
  '3months': ()=>{ const d=new Date(); d.setMonth(d.getMonth()-3); return [fmtDate(d),fmtDate(new Date())]; },
  year:  ()=>[`${new Date().getFullYear()}-01-01`, fmtDate(new Date())]
};

function applyPeriodFilter(period) {
  [filters.from, filters.to] = (PERIOD_MAP[period]||PERIOD_MAP.all)();
  const f=$('inv-filter-from'), t=$('inv-filter-to');
  if(f) f.value=filters.from; if(t) t.value=filters.to;
  renderInvoiceList();
}

function populateCustomerFilter() {
  if(!ssInvCustomer) return;
  const custByName = Object.fromEntries(customers.map(c=>[c.name, c]));
  const names=[...new Set(invoices.map(i=>i.customer.name))].sort();
  const prev=$('inv-filter-customer').value;
  ssInvCustomer.setItems([{value:'', label:'-- 업체 검색 --'}, ...names.map(n=>{
    const addr = custByName[n]?.address||'';
    return {value:n, label:n, sub:addr, searchText:n+' '+addr};
  })]);
  ssInvCustomer.setValue(prev);
}

function updateInvFilterBalance() {
  const card=$('inv-filter-balance'), name=filters.customer;
  if(!name){card.classList.add('hidden');return;}
  const c=customers.find(x=>x.name===name);
  const bal=c?getCustomerBalance(c.id):0;
  $('inv-filter-cust-name').textContent=name;
  const balEl=$('inv-filter-bal');
  balEl.textContent=num(bal)+'원'; balEl.style.color=bal>0?'var(--danger)':'var(--success)';
  card.classList.remove('hidden');
}

function renderInvoiceList() {
  populateCustomerFilter();
  const list=$('invoice-list'), filtered=filterInvoices();
  if(!filtered.length){list.innerHTML='<div class="empty">거래명세표가 없습니다</div>';return;}
  const totalSum = filtered.reduce((s,i)=>s+i.total,0);
  const totalPay = filtered.reduce((s, inv) => {
    if (!inv.customerId) return s;
    return s + getPaymentsByCustomerDate(inv.customerId, inv.dateKey).reduce((ss, p) => ss + p.amount, 0);
  }, 0);
  list.innerHTML = `<table class="inv-list-table"><thead><tr>
    <th style="width:28px"><input type="checkbox" id="inv-check-all" onclick="toggleAllInvoices(this)"></th>
    <th>날짜</th><th>업체명</th><th>금액</th><th>수금</th><th style="width:24px">✍</th>
    </tr></thead><tbody>
    ${filtered.map(inv=>{
      const ck=selectedInvoiceIds.has(inv.id)?'checked':'', dk=inv.dateKey, sd=dk?dk.slice(5):inv.date;
      const ip=inv.customerId?getPaymentsByCustomerDate(inv.customerId,dk).reduce((s,p)=>s+p.amount,0):0;
      return `<tr onclick="showInvoiceDetail('${inv.id}')" style="cursor:pointer">
        <td onclick="event.stopPropagation()"><input type="checkbox" ${ck} onclick="toggleInvoiceSelect('${inv.id}',this)"></td>
        <td class="inv-td-date">${esc(sd)}</td><td class="inv-td-name">${esc(inv.customer.name)}</td>
        <td class="inv-td-total">${inv.total>0?num(inv.total):'-'}</td>
        <td style="text-align:center;font-size:12px;color:${(inv.payment||ip)>0?'#43a047':'#ccc'}">${(inv.payment||ip)>0?num(inv.payment||ip):'-'}</td>
        <td style="text-align:center;font-size:14px">${inv.signature?'✔':''}</td></tr>`;
    }).join('')}
    </tbody><tfoot><tr>
      <td colspan="3" style="text-align:right;font-weight:700;font-size:12px">합계 (${filtered.length}건)</td>
      <td class="inv-td-total" style="font-weight:700">${num(totalSum)}</td>
      <td style="text-align:center;font-size:12px;font-weight:700;color:#43a047">${totalPay>0?num(totalPay):'-'}</td>
      <td></td>
    </tr></tfoot></table>
    <div id="inv-combined-btn-area" class="hidden" style="margin-top:8px">
      <div id="inv-combined-btn-label" style="text-align:center;font-size:12px;color:#555;margin-bottom:6px">0건 선택</div>
      <div class="detail-actions"><button class="btn btn-primary" id="btn-combine-date" style="flex:1" onclick="showCombinedByDate()">날짜별</button><button class="btn btn-outline" id="btn-combine-total" style="flex:1" onclick="showCombinedTotal()">합계</button></div>
    </div>`;
  const cnt=selectedInvoiceIds.size, allCb=$('inv-check-all'), btnArea=$('inv-combined-btn-area');
  if(allCb) allCb.checked = filtered.length>0 && filtered.every(i=>selectedInvoiceIds.has(i.id));
  if(btnArea){if(cnt>0){btnArea.classList.remove('hidden');$('inv-combined-btn-label').textContent=`${cnt}건 선택`;}else btnArea.classList.add('hidden');}
}

// ─── Invoice Detail ───
function showInvoiceDetail(id) {
  if (currentPage) navHistory.push(currentPage);
  currentPage = 'page-invoice-detail';
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.remove('active'));
  $('page-invoice').classList.add('active');
  document.querySelector('[data-page="page-invoice"]').classList.add('active');
  $('invoice-list-section').classList.add('hidden');
  $('invoice-detail-section').classList.remove('hidden');
  $('invoice-combined-section').classList.add('hidden');
  currentInvoiceId=id; renderInvoiceDetail(id);
}

function renderInvoiceDetail(id) {
  const inv=invoices.find(i=>i.id===id); if(!inv){goBack();return;}
  const s=inv.supplier, c=inv.customer;
  $('invoice-detail-content').innerHTML = `<div class="invoice" id="invoice-capture">
    <div class="invoice-title">거 래 명 세 표</div>
    <div class="invoice-date">${esc(inv.date)}</div>
    <div class="invoice-header">
      <div class="invoice-section"><h4>공급자</h4><p>상호: ${esc(s.companyName||'(미설정)')}<br>${s.ceoName?`대표자: ${esc(s.ceoName)}<br>`:''}사업자번호: ${esc(s.bizNumber||'-')}<br>주소: ${esc(s.address||'-')}<br>전화: ${esc(s.phone||'-')}</p>
      ${(()=>{const st=getEffectiveStamp(s);return st?`<img src="${st}" class="invoice-stamp" alt="도장">`:''})()}</div>
      <div class="invoice-section"><h4>공급받는자</h4><p>${c.type==='individual'?'성명':'상호'}: ${esc(c.name)}<br>${c.type!=='individual'?`사업자번호: ${esc(c.biznum||'-')}<br>`:''}담당자: ${esc(c.contact||'-')}<br>주소: ${esc(c.address||'-')}<br>전화: ${esc(c.phone||'-')}</p></div>
    </div>
    ${inv.items.length ? `${renderItemsTable(inv.items)}
    <table class="invoice-table"><tr><th>공급가액</th><th>세액</th><th>합계금액</th></tr><tr><td>${num(inv.supply)}원</td><td>${num(inv.tax)}원</td><td><strong>${num(inv.total)}원</strong></td></tr></table>
    <div class="invoice-total">합계: ${num(inv.total)}원</div>` : ''}
    ${renderPaymentBadge(inv.payment, inv.items.length)}
    <div style="display:flex;justify-content:space-between;margin-top:20px;align-items:flex-end">
      <div style="text-align:center;flex:1"><p style="font-size:12px;margin-bottom:4px">공급자 (인)</p>${s.companyName?`<div style="font-size:11px;font-weight:600">${esc(s.companyName)}</div>`:''}<div style="width:80px;border-bottom:1px solid #333;margin:8px auto 0"></div></div>
      <div style="text-align:center;flex:1"><p style="font-size:12px;margin-bottom:4px">인수자 서명</p>
        <div class="stamp-area" style="margin:0 auto">${inv.signature?`<img src="${inv.signature}" style="max-width:100%;max-height:100%;object-fit:contain">`:'<span style="font-size:11px;color:#aaa">미서명</span>'}</div>
      </div>
    </div></div>`;
  $('btn-sign').textContent = inv.signature?'재서명':'서명';
  // 업체명 + 전체 미수금
  $('inv-detail-cust-name').textContent = inv.customer.name;
  const bal = inv.customerId ? getCustomerBalance(inv.customerId) : 0;
  const balEl = $('inv-detail-bal');
  balEl.textContent = num(bal) + '원';
  balEl.style.color = bal > 0 ? '#e53935' : '#43a047';
}

function deleteInvoice(id) { if(!confirm('명세표를 삭제하시겠습니까?'))return; invoices=invoices.filter(i=>i.id!==id); save('invoices',invoices); goBack(); }

function editInvoice() {
  const inv = invoices.find(i=>i.id===currentInvoiceId);
  if (!inv) return;
  editingInvoiceId = inv.id;
  // 배달 탭으로 이동
  showPage('page-delivery');
  // 날짜 복원
  $('del-date').value = inv.dateKey;
  // 업체 선택 복원
  ssDelCustomer.setValue(inv.customerId);
  onCustomerChange();
  // 수량 복원
  deliveryQtys = {};
  inv.items.forEach(item => {
    const p = products.find(pr => pr.name === item.name);
    if (p) deliveryQtys[p.id] = item.qty;
  });
  products.forEach(p => {
    const el = $(`dqty-${p.id}`);
    if (el) el.textContent = deliveryQtys[p.id] || 0;
  });
  // 수금액 복원
  if (inv.payment) $('del-payment').value = num(inv.payment);
  updateDeliveryTotal();
  // 버튼 텍스트 변경 + 취소 버튼 표시
  $('btn-create-invoice').textContent = '명세표 수정 저장';
  $('btn-cancel-edit').classList.remove('hidden');
}

function cancelEditInvoice() {
  const returnId = editingInvoiceId;
  editingInvoiceId = null;
  deliveryQtys = {};
  $('del-payment').value = '';
  $('btn-cancel-edit').classList.add('hidden');
  $('btn-create-invoice').textContent = '거래명세표 작성';
  if (returnId) showInvoiceDetail(returnId);
  else showPage('page-invoice');
}

// ─── Signature Modal ───
let resizeTimer=null, sigResizeObserver=null;
// 바운딩 박스용 임시 캔버스 (매 호출마다 생성 방지)
let _sigTmpCv=null;
function sigTmpCanvas(w,h){
  if(!_sigTmpCv) _sigTmpCv=document.createElement('canvas');
  _sigTmpCv.width=w; _sigTmpCv.height=h;
  return _sigTmpCv;
}
function sigBounds(ctx,w,h){
  const d=ctx.getImageData(0,0,w,h).data;
  let x1=w, y1=h, x2=0, y2=0, ok=false;
  for(let y=0; y<h; y++) for(let x=0; x<w; x++){
    if(d[(y*w+x)*4+3]>0){ x1=Math.min(x1,x); x2=Math.max(x2,x); y1=Math.min(y1,y); y2=Math.max(y2,y); ok=true; }
  }
  if(!ok) return null;
  const pad=8;
  return{ x:Math.max(0,x1-pad), y:Math.max(0,y1-pad), x2:Math.min(w-1,x2+pad), y2:Math.min(h-1,y2+pad) };
}
function resizeSigCanvas() {
  const wrap=$('sig-modal-canvas-wrap'), cv=$('sig-modal-canvas');
  if(!wrap||!cv||$('sig-modal').classList.contains('hidden')) return;
  const newW=wrap.clientWidth, newH=wrap.clientHeight;
  if(newW<=0||newH<=0) return;
  if(cv.width===newW && cv.height===newH) return;
  cv.width=newW; cv.height=newH;
  sig.ctx=cv.getContext('2d'); sig.ctx.strokeStyle='#000'; sig.ctx.lineWidth=5; sig.ctx.lineCap='round'; sig.ctx.lineJoin='round';
  if(sig.originalData){const img=new Image();img.onload=()=>{
    const tmp=sigTmpCanvas(img.width, img.height);
    const tc=tmp.getContext('2d'); tc.drawImage(img,0,0);
    const b=sigBounds(tc,tmp.width,tmp.height);
    if(!b) return;
    const cw=b.x2-b.x+1, ch=b.y2-b.y+1;
    const wasLandscape=!!sig.originalData.landscape;
    const needsRotation=sig.landscape!==wasLandscape;
    const fitW=needsRotation?ch:cw, fitH=needsRotation?cw:ch;
    const scale=Math.min(cv.width*0.85/fitW, cv.height*0.85/fitH, 1.5);
    if(needsRotation) {
      sig.ctx.save();
      sig.ctx.translate(cv.width/2, cv.height/2);
      sig.ctx.rotate(sig.landscape ? -Math.PI/2 : Math.PI/2);
      sig.ctx.drawImage(tmp, b.x, b.y, cw, ch, -cw*scale/2, -ch*scale/2, cw*scale, ch*scale);
      sig.ctx.restore();
    } else {
      const dw=cw*scale, dh=ch*scale;
      sig.ctx.drawImage(tmp, b.x, b.y, cw, ch, (cv.width-dw)/2, (cv.height-dh)/2, dw, dh);
    }
  };img.src=sig.originalData.data;}
}

function debouncedResizeSig() {
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{ requestAnimationFrame(resizeSigCanvas); }, 150);
}

function startSigResizeObserver() {
  const wrap=$('sig-modal-canvas-wrap');
  if(!wrap || sigResizeObserver) return;
  sigResizeObserver = new ResizeObserver(debouncedResizeSig);
  sigResizeObserver.observe(wrap);
}
function stopSigResizeObserver() {
  if(sigResizeObserver){sigResizeObserver.disconnect(); sigResizeObserver=null;}
}

function setNativeOrientation(mode) {
  if (window.AndroidOrientation) window.AndroidOrientation.setOrientation(mode);
  else { try { screen.orientation?.lock?.(mode==='portrait'?'portrait-primary':'any').catch(()=>{}); } catch(e) {} }
}

function openSignatureModal() {
  sig.originalData = null;
  $('sig-modal').classList.remove('hidden');
  setNativeOrientation('unlock');
  startSigResizeObserver();
  setTimeout(()=>{
    resizeSigCanvas();
    const inv=invoices.find(i=>i.id===currentInvoiceId);
    if(inv?.signature){const cv=$('sig-modal-canvas');const img=new Image();img.onload=()=>{sig.ctx.drawImage(img,0,0,cv.width,cv.height);sig.originalData={data:inv.signature,w:img.width,h:img.height,landscape:false};};img.src=inv.signature;}
  },60);
}
function closeSignatureModal(){
  stopSigResizeObserver();
  const modal = $('sig-modal');
  modal.classList.add('hidden');
  modal.style.transform = '';
  modal.style.transformOrigin = '';
  modal.style.width = '';
  modal.style.height = '';
  modal.style.top = '';
  modal.style.left = '';
  sig.landscape = false;
  setNativeOrientation('portrait');
}

function toggleSigOrientation(){
  sig.landscape = !sig.landscape;
  if (window.AndroidOrientation) {
    setNativeOrientation(sig.landscape ? 'landscape' : 'unlock');
  } else {
    // 웹 브라우저 폴백 — CSS transform
    const modal = $('sig-modal');
    if (sig.landscape) {
      const vw = window.innerWidth, vh = window.innerHeight;
      modal.style.transform = 'rotate(90deg)';
      modal.style.transformOrigin = 'top left';
      modal.style.width = vh + 'px';
      modal.style.height = vw + 'px';
      modal.style.top = '0';
      modal.style.left = vw + 'px';
    } else {
      modal.style.transform = '';
      modal.style.transformOrigin = '';
      modal.style.width = '';
      modal.style.height = '';
      modal.style.top = '';
      modal.style.left = '';
    }
    debouncedResizeSig();
  }
}
function clearModalSignature(){const cv=$('sig-modal-canvas');if(sig.ctx)sig.ctx.clearRect(0,0,cv.width,cv.height);sig.originalData=null;}
function saveModalSignature(){
  const cv=$('sig-modal-canvas'), blank=document.createElement('canvas'); blank.width=cv.width; blank.height=cv.height;
  if(cv.toDataURL()===blank.toDataURL()){alert('서명을 해주세요');return;}
  const idx=invoices.findIndex(i=>i.id===currentInvoiceId);
  if(idx>=0){invoices[idx].signature=cv.toDataURL('image/png');save('invoices',invoices);renderInvoiceDetail(currentInvoiceId);}
  closeSignatureModal();
}
function initSignatureModal(){
  const cv=$('sig-modal-canvas');
  const pos=e=>{
    const cv=e.target, r=cv.getBoundingClientRect();
    if(sig.landscape && !window.AndroidOrientation) {
      // CSS transform rotate(90deg) 보정: 화면 좌표→캔버스 좌표 변환
      return{x:e.clientY-r.top, y:r.right-e.clientX};
    }
    return{x:e.clientX-r.left,y:e.clientY-r.top};
  };
  cv.addEventListener('pointerdown',e=>{if(!sig.ctx)return;sig.drawing=true;cv.setPointerCapture(e.pointerId);const p=pos(e);sig.ctx.beginPath();sig.ctx.moveTo(p.x,p.y);});
  cv.addEventListener('pointermove',e=>{if(!sig.drawing||!sig.ctx)return;e.preventDefault();const p=pos(e);sig.ctx.lineTo(p.x,p.y);sig.ctx.stroke();sig.ctx.beginPath();sig.ctx.moveTo(p.x,p.y);});
  cv.addEventListener('pointerup',()=>{
    sig.drawing=false;
    // 현재 캔버스 상태를 원본으로 저장 (현재 방향 기준)
    const cv2=$('sig-modal-canvas');
    sig.originalData = { data:cv2.toDataURL(), w:cv2.width, h:cv2.height, landscape: sig.landscape };
  });
  cv.addEventListener('pointercancel',()=>{sig.drawing=false;});
}

// ─── Invoice Selection ───
function toggleInvoiceSelect(id,cb){if(cb.checked)selectedInvoiceIds.add(id);else selectedInvoiceIds.delete(id);syncCombinedBtn();}
function toggleAllInvoices(cb){
  $('invoice-list').querySelectorAll('tbody input[type="checkbox"]').forEach(b=>{
    const id=b.getAttribute('onclick').match(/'([^']+)'/)?.[1];
    if(id){if(cb.checked)selectedInvoiceIds.add(id);else selectedInvoiceIds.delete(id);b.checked=cb.checked;}
  }); syncCombinedBtn();
}
function syncCombinedBtn(){
  const cnt=selectedInvoiceIds.size, area=$('inv-combined-btn-area'), allCb=$('inv-check-all');
  if(area){if(cnt>0){area.classList.remove('hidden');$('inv-combined-btn-label').textContent=`${cnt}건 선택`;}else area.classList.add('hidden');}
  if(allCb){const boxes=document.querySelectorAll('#invoice-list tbody input[type="checkbox"]');allCb.checked=boxes.length>0&&[...boxes].every(b=>b.checked);}
}
function clearInvoiceSelection(){selectedInvoiceIds.clear();renderInvoiceList();}

function getSelectedInvoices() {
  if (!selectedInvoiceIds.size) { alert('명세표를 선택하세요'); return null; }
  return invoices.filter(i => selectedInvoiceIds.has(i.id));
}
function openCombinedView() {
  $('invoice-list-section').classList.add('hidden');
  $('invoice-detail-section').classList.add('hidden');
  $('invoice-combined-section').classList.remove('hidden');
}

// 날짜별 보기
function showCombinedByDate() {
  const sel = getSelectedInvoices(); if (!sel) return;
  openCombinedView();
  // 날짜별 그룹
  const byDate = {};
  sel.forEach(inv => {
    const dk = inv.dateKey;
    if (!byDate[dk]) byDate[dk] = { date: inv.date, dateKey: dk, items: [], total: 0, payment: 0 };
    byDate[dk].items.push(...inv.items);
    byDate[dk].total += inv.total;
    byDate[dk].payment += (inv.payment || 0);
  });
  const dates = Object.keys(byDate).sort();
  const gt = sel.reduce((s, i) => s + i.total, 0);
  const gp = sel.reduce((s, i) => s + (i.payment || 0), 0);

  $('invoice-combined-content').innerHTML = `<div class="invoice" id="combined-capture">
    <div class="invoice-title">날짜별 거래내역</div>
    ${dates.map(dk => {
      const g = byDate[dk];
      return `<div style="border:1px solid #ddd;border-radius:8px;padding:10px;margin-bottom:10px">
        <div style="font-weight:700;font-size:14px;margin-bottom:6px">${esc(g.date)}</div>
        ${renderItemsTable(g.items)}
        <div style="display:flex;justify-content:flex-end;gap:16px;font-size:13px;margin-top:4px">
          ${g.total > 0 ? `<span>매출: <strong>${num(g.total)}원</strong></span>` : ''}
          ${g.payment > 0 ? `<span style="color:var(--success)">수금: <strong>${num(g.payment)}원</strong></span>` : ''}
        </div></div>`;
    }).join('')}
    <div style="border-top:2px solid #333;padding-top:10px;margin-top:8px;display:flex;justify-content:flex-end;gap:20px;font-size:15px;font-weight:700">
      <span>총 매출: ${num(gt)}원</span>
      ${gp > 0 ? `<span style="color:#43a047">총 수금: ${num(gp)}원</span>` : ''}
    </div></div>`;
}

// 합계 보기 (업체별)
function showCombinedTotal() {
  const sel = getSelectedInvoices(); if (!sel) return;
  openCombinedView();
  const groups = {};
  sel.forEach(inv => {
    const k = inv.customer.name;
    if (!groups[k]) groups[k] = { customer: inv.customer, items: [], total: 0, supply: 0, tax: 0, payment: 0 };
    groups[k].items.push(...inv.items);
    groups[k].total += inv.total;
    groups[k].supply += inv.supply;
    groups[k].tax += inv.tax;
    groups[k].payment += (inv.payment || 0);
  });
  const gt = sel.reduce((s, i) => s + i.total, 0), gs = sel.reduce((s, i) => s + i.supply, 0), gx = sel.reduce((s, i) => s + i.tax, 0);
  const gp = sel.reduce((s, i) => s + (i.payment || 0), 0);
  const dateRange = sel.map(i => i.date).filter((v, i, a) => a.indexOf(v) === i).sort();

  $('invoice-combined-content').innerHTML = `<div class="invoice" id="combined-capture">
    <div class="invoice-title">거 래 명 세 표 (합산)</div>
    <div class="invoice-date">${dateRange[0]}${dateRange.length > 1 ? ' ~ ' + dateRange[dateRange.length - 1] : ''}</div>
    ${Object.values(groups).map(g => `<div style="border:1px solid #ddd;border-radius:8px;padding:10px;margin-bottom:10px">
      <div style="font-weight:700;font-size:14px;margin-bottom:6px">${esc(g.customer.name)}</div>
      ${renderItemsTable(g.items)}
      <div style="display:flex;justify-content:flex-end;gap:16px;font-size:13px;margin-top:4px">
        ${g.total > 0 ? `<span>소계: <strong>${num(g.total)}원</strong></span>` : ''}
        ${g.payment > 0 ? `<span style="color:var(--success)">수금: <strong>${num(g.payment)}원</strong></span>` : ''}
      </div></div>`).join('')}
    <table class="invoice-table" style="margin-top:8px"><tr><th>총 공급가액</th><th>총 세액</th><th>총 합계</th></tr><tr><td>${num(gs)}원</td><td>${num(gx)}원</td><td><strong>${num(gt)}원</strong></td></tr></table>
    <div style="display:flex;justify-content:flex-end;gap:20px;font-size:15px;font-weight:700;margin-top:8px">
      <span>총 합계: ${num(gt)}원</span>
      ${gp > 0 ? `<span style="color:#43a047">총 수금: ${num(gp)}원</span>` : ''}
    </div></div>`;
}

// ─── Share / Download ───
function captureAndShare(elId, fileName, onDone) {
  const el = $(elId); if(!el) return;
  html2img(el).then(cv => cv.toBlob(blob => {
    const file = new File([blob], fileName, {type:'image/png'});
    if (navigator.canShare?.({files:[file]})) navigator.share({files:[file],title:fileName.replace('.png','')}).then(onDone).catch(onDone);
    else { downloadBlob(blob, fileName); onDone(); }
  },'image/png')).catch(()=>alert('저장 실패. 스크린샷을 이용해 주세요.'));
}
function shareInvoice(){$('share-confirm-modal').classList.remove('hidden');}
function closeShareConfirm(){$('share-confirm-modal').classList.add('hidden');}
function doSaveInvoice(){
  closeShareConfirm();
  lastSelectedCustomerId=null;
  goBack();
}
function doShareInvoice(){
  closeShareConfirm();
  const btn=$('btn-share'); btn.disabled=true; btn.textContent='처리중...';
  captureAndShare('invoice-capture','거래명세표.png',()=>{btn.disabled=false;btn.textContent='전송 / 저장';lastSelectedCustomerId=null;showPage('page-delivery');});
}
function shareCombinedInvoice(){captureAndShare('combined-capture','합산명세표.png',()=>goBack());}

// ─── Settings ───
function loadSettings(){
  $('set-company').value=settings.companyName||''; $('set-ceo').value=settings.ceoName||'';
  $('set-biz').value=settings.bizNumber||''; $('set-addr').value=settings.address||''; $('set-phone').value=settings.phone||'';
  const prev=$('set-stamp-preview'), rm=$('btn-remove-stamp');
  if(settings.stamp){prev.src=settings.stamp;prev.classList.remove('hidden');rm.classList.remove('hidden');}
  else{prev.classList.add('hidden');rm.classList.add('hidden');}
  $('btn-search-set-addr').disabled = true;
  $('btn-search-set-addr').style.opacity = '0.4';
  renderProductList(); renderAutoBackupList();
}
function toggleSettingsEdit(editable) {
  if (!editable) loadSettings();
  document.querySelectorAll('.set-field').forEach(el => el.disabled = !editable);
  $('btn-search-set-addr').disabled = !editable;
  $('btn-search-set-addr').style.opacity = editable ? '1' : '0.4';
  $('btn-edit-settings').classList.toggle('hidden', editable);
  $('btn-save-settings').classList.toggle('hidden', !editable);
  $('btn-stamp-upload').classList.toggle('hidden', !editable);
  $('btn-data-mgmt').classList.toggle('hidden', editable);
  $('btn-cancel-settings').classList.toggle('hidden', !editable);
  $('set-title-normal').classList.toggle('hidden', editable);
  $('set-title-edit').classList.toggle('hidden', !editable);
}

function saveSettings(){
  settings.companyName=$('set-company').value.trim(); settings.ceoName=$('set-ceo').value.trim();
  settings.bizNumber=$('set-biz').value.trim(); settings.address=$('set-addr').value.trim(); settings.phone=$('set-phone').value.trim();
  save('settings',settings);
  toggleSettingsEdit(false);
  alert('저장되었습니다');
}
function removeStamp(){settings.stamp=null;save('settings',settings);$('set-stamp-preview').classList.add('hidden');$('btn-remove-stamp').classList.add('hidden');}

// ─── Backup ───
function openBackupMenu(){renderAutoBackupList();const o=$('backup-menu-overlay');o.classList.remove('hidden');o.style.display='flex';}
function closeBackupMenu(){const o=$('backup-menu-overlay');o.classList.add('hidden');o.style.display='';}
function exportBackup(){
  const blob=new Blob([JSON.stringify({...getSnapshot(),exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});
  const d=new Date(), ds=`${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  downloadBlob(blob,`생수배달_백업_${ds}.json`);
}
function importBackup(file){
  if(!file)return; const r=new FileReader();
  r.onload=e=>{try{const d=JSON.parse(e.target.result);if(!d.version||!d.settings){alert('올바른 백업 파일이 아닙니다.');return;}if(!confirm('현재 데이터를 모두 덮어쓰고 백업 파일로 복원할까요?'))return;restoreData(d);alert('복원 완료되었습니다.');}catch{alert('파일을 읽는 중 오류가 발생했습니다.');}};
  r.readAsText(file);
}
function autoBackupIfNeeded(){
  const ab=load('autoBackups',[]), last=ab.length?ab[0].ts:0;
  if(Date.now()-last<7*24*3600*1000)return;
  ab.unshift({ts:Date.now(),label:new Date().toLocaleDateString('ko-KR'),data:getSnapshot()});
  if(ab.length>7) ab.length=7; save('autoBackups',ab);
}
function renderAutoBackupList(){
  const list=$('auto-backup-list'); if(!list)return;
  const ab=load('autoBackups',[]);
  if(!ab.length){list.innerHTML='<div class="empty" style="padding:8px 0;font-size:13px">자동 백업 기록 없음</div>';return;}
  list.innerHTML=ab.map((b,i)=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #eee"><span style="font-size:13px">📦 ${b.label} 자동 백업</span><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="restoreAutoBackup(${i})">복원</button></div>`).join('');
}
function restoreAutoBackup(idx){
  const ab=load('autoBackups',[]), b=ab[idx]; if(!b)return;
  if(!confirm(`${b.label} 자동 백업으로 복원할까요?\n현재 데이터는 덮어써집니다.`))return;
  restoreData(b.data); alert('복원 완료되었습니다.');
}

// ─── Stamp ───
function generateAutoStamp(name){
  if(!name)return null;
  const W=56,H=72,cv=document.createElement('canvas'); cv.width=W; cv.height=H;
  const ctx=cv.getContext('2d'), cx=W/2, cy=H/2, red='rgba(190,18,18,0.88)';
  ctx.strokeStyle=red; ctx.lineWidth=2.5; ctx.beginPath(); ctx.ellipse(cx,cy,cx-3,cy-3,0,0,Math.PI*2); ctx.stroke();
  ctx.fillStyle=red; ctx.textAlign='center'; ctx.textBaseline='middle';
  const chars=[...name], n=chars.length, fs=Math.min(Math.round((H-20)/n*0.82),Math.round(W*0.45));
  ctx.font=`bold ${fs}px sans-serif`;
  const startY=cy-fs*n/2+fs/2;
  chars.forEach((ch,i)=>ctx.fillText(ch,cx,startY+i*fs));
  return cv.toDataURL('image/png');
}
function getEffectiveStamp(s){return s.stamp||s.ceoName&&generateAutoStamp(s.ceoName)||null;}

// ─── CSV ───
function parseCSV(text){
  return text.replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n').map(line=>{
    const cols=[];let cur='',inQ=false;
    for(const ch of line){if(ch==='"')inQ=!inQ;else if(ch===','&&!inQ){cols.push(cur.trim());cur='';}else cur+=ch;}
    cols.push(cur.trim());return cols;
  }).filter(r=>r.some(c=>c!==''));
}
function formatDateStr(raw){const m=raw.match(/^(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})$/);return m?`${m[1]}년 ${+m[2]}월 ${+m[3]}일`:raw;}
function normalizeDateKey(raw){const m=raw.match(/^(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})$/);return m?`${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`:raw;}

// 통합 중복 방지
function isCustomerDuplicate(name, phone, biznum) {
  return customers.some(c => {
    if (biznum && c.biznum) return c.biznum.replace(/-/g,'') === biznum.replace(/-/g,'');
    if (phone && c.phone) return c.name === name && c.phone === phone;
    return c.name === name;
  });
}

function importCustomersCSV(file){
  if(!file)return;const r=new FileReader();
  r.onload=e=>{const rows=parseCSV(e.target.result);if(rows.length<2){alert('데이터가 없습니다.');return;}let added=0,skip=0;
    for(let i=1;i<rows.length;i++){const R=rows[i],name=R[0]||'';if(!name){skip++;continue;}
      const contact=R[1]||'',phone=R[2]||'',typeRaw=(R[3]||'').replace(/\s/g,''),type=typeRaw==='개인'?'individual':'business',biznum=R[4]||'',address=R[5]||'';
      if(isCustomerDuplicate(name,phone,biznum)){skip++;continue;}
      customers.push({id:Date.now().toString()+'_'+i,name,contact,phone,type,biznum:type==='business'?biznum:'',address,customPrices:{}});added++;}
    save('customers',customers);renderCustomerList();alert(`업체 등록 완료: ${added}개 추가, ${skip}개 건너뜀`);};
  r.readAsText(file,'UTF-8');
}
function downloadCustomerCSVTemplate(){
  const csv='\uFEFF업체명,담당자,전화번호,유형(사업자/개인),사업자번호,주소\n광명 마트,김철수,010-1111-2222,사업자,135-23-45678,경기도 광명시 광명동 456번지\n철산 카페,박지민,010-5555-6666,개인,,경기도 광명시 철산동 321번지';
  downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),'업체_등록_샘플.csv');
}

// 업체/명세표 CSV 모달
function openCustomerCsvModal(){const m=$('customer-csv-modal');m.classList.remove('hidden');m.style.display='flex';}
function closeCustomerCsvModal(){const m=$('customer-csv-modal');m.classList.add('hidden');m.style.display='';}
function openInvoiceCsvModal(){const m=$('invoice-csv-modal');m.classList.remove('hidden');m.style.display='flex';}
function closeInvoiceCsvModal(){const m=$('invoice-csv-modal');m.classList.add('hidden');m.style.display='';}

// 홈택스 매출전자세금계산서 XLS 업로드
function importHometaxXLS(file){
  if(!file)return;
  const r=new FileReader();
  r.onload=e=>{
    try{
      const wb=XLSX.read(e.target.result,{type:'array'});
      const sh=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(sh,{header:1,defval:''});
      // Row 5가 헤더, Row 6+가 데이터
      if(rows.length<7){alert('홈택스 데이터가 없습니다.');return;}
      const seen=new Set();let added=0,skip=0;
      for(let i=6;i<rows.length;i++){
        const R=rows[i];
        const biznum=String(R[9]||'').trim();
        const name=String(R[11]||'').trim();
        const contact=String(R[12]||'').trim();
        const address=String(R[13]||'').trim();
        if(!name||!biznum)continue;
        // 파일 내 중복 제거 (사업자번호 기준)
        const bkey=biznum.replace(/-/g,'');
        if(seen.has(bkey)){skip++;continue;}
        seen.add(bkey);
        // 기존 데이터와 중복 체크
        if(isCustomerDuplicate(name,'',biznum)){skip++;continue;}
        customers.push({
          id:Date.now().toString()+'_h'+i,
          name,contact,phone:'',type:'business',
          biznum,address,customPrices:{}
        });
        added++;
      }
      save('customers',customers);renderCustomerList();
      alert(`홈택스 거래처 등록 완료\n추가: ${added}개 | 건너뜀(중복): ${skip}개`);
    }catch(err){
      alert('파일 읽기 오류:\n'+err.message+'\n\n홈택스 매출전자세금계산서 XLS 파일인지 확인하세요.');
    }
  };
  r.readAsArrayBuffer(file);
}
function importInvoicesCSV(file){
  if(!file)return;const r=new FileReader();
  r.onload=e=>{const rows=parseCSV(e.target.result);if(rows.length<2){alert('데이터가 없습니다.');return;}
    const groups={},order=[];
    for(let i=1;i<rows.length;i++){const R=rows[i],dr=(R[0]||'').trim(),cn=(R[1]||'').trim(),it=(R[2]||'').trim(),q=parseInt(R[3])||0,pr=parseInt(R[4])||0;
      if(!dr||!cn||!it||q<=0)continue;const k=dr+'||'+cn;if(!groups[k]){groups[k]={dateRaw:dr,custName:cn,items:[]};order.push(k);}groups[k].items.push({name:it,qty:q,price:pr});}
    if(!order.length){alert('유효한 데이터가 없습니다.\nCSV 형식을 확인하세요.');return;}
    let added=0;order.forEach(k=>{const g=groups[k],c=customers.find(x=>x.name===g.custName),total=g.items.reduce((s,i)=>s+i.qty*i.price,0),supply=Math.round(total/1.1),tax=total-supply;
      invoices.unshift({id:'inv'+Date.now()+'_'+added,date:formatDateStr(g.dateRaw),dateKey:normalizeDateKey(g.dateRaw),customerId:c?c.id:null,supplier:{...settings},
        customer:{name:g.custName,biznum:c?(c.biznum||''):'',contact:c?(c.contact||''):'',address:c?(c.address||''):'',phone:c?(c.phone||''):'',type:c?(c.type||'business'):'business'},
        items:g.items,total,supply,tax,signature:null});added++;});
    save('invoices',invoices);renderInvoiceList();alert(`명세서 등록 완료: ${added}건 추가`);};
  r.readAsText(file,'UTF-8');
}
function downloadInvoiceCSVTemplate(){
  const csv='\uFEFF날짜(YYYY-MM-DD),업체명,품목명,수량,단가\n2026-03-24,광명 마트,생수 2L,50,1000\n2026-03-24,광명 마트,생수 500ml,100,500\n2026-03-25,하안 편의점,생수 2L,30,950';
  downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),'명세서_등록_샘플.csv');
}

// ─── Init ───
document.addEventListener('DOMContentLoaded', () => {
  initDummyData(); migrateData(); autoBackupIfNeeded(); initSubscription();
  // 천단위 콤마 포맷 (정적 + 동적 요소 모두 처리)
  document.addEventListener('input', e => {
    for (const [cls, fn] of Object.entries(FORMATTERS)) if (e.target.classList.contains(cls)) { fn(e.target); break; }
  });
  // 모든 date input을 커스텀 달력 모달로 연결
  document.querySelectorAll('input[type="date"]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); el.blur(); openCalModal(el.id); });
  });
  // Nav
  document.querySelectorAll('.bottom-nav button').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
  // Customer
  $('cust-search-input').addEventListener('input', renderCustomerList);
  $('cf-visit-type').addEventListener('change', function(){ renderVisitDetail(this.value, ''); });
  $('btn-search-addr').addEventListener('click', () => openAddrSearch('cf-address', 'cf-address-detail'));
  $('btn-add-customer').addEventListener('click',()=>showCustomerForm(null));
  $('cf-save').addEventListener('click',saveCustomer);
  $('cf-edit-btn').addEventListener('click', () => toggleCustomerInfoEdit(true));
  $('cf-delete').addEventListener('click',()=>{if(editingId)deleteCustomer(editingId);});
  // Product
  $('btn-add-product').addEventListener('click',()=>showProductForm(null));
  $('pf-save').addEventListener('click',saveProduct);
  $('pf-cancel').addEventListener('click',hideProductForm);
  $('pf-delete').addEventListener('click',()=>{if(editingId)deleteProduct(editingId);});
  // Delivery (searchable select)
  ssDelCustomer = initSearchableSelect('del-customer-input','del-customer','del-customer-dropdown','-- 업체 검색 --', onCustomerChange);
  $('btn-create-invoice').addEventListener('click',createInvoice);
  $('btn-day-prev').addEventListener('click', () => moveDay(-1));
  $('btn-day-next').addEventListener('click', () => moveDay(1));
  $('del-date').addEventListener('change', refreshDayAlerts);
  $('btn-cancel-edit').addEventListener('click',cancelEditInvoice);
  $('del-payment').addEventListener('input',updateActionButton);
  // Invoice detail
  $('btn-sign').addEventListener('click',openSignatureModal);
  $('btn-share').addEventListener('click',shareInvoice);
  $('btn-delete-invoice').addEventListener('click',()=>{if(currentInvoiceId)deleteInvoice(currentInvoiceId);});
  $('btn-edit-invoice').addEventListener('click', editInvoice);
  // Invoice filters (searchable select)
  ssInvCustomer = initSearchableSelect('inv-filter-customer-input','inv-filter-customer','inv-filter-customer-dropdown','-- 업체 검색 --', function(v){
    filters.customer=v; selectedInvoiceIds.clear();
    updateInvFilterBalance();
    renderInvoiceList();
  });
  $('inv-filter-period').addEventListener('change',function(){applyPeriodFilter(this.value);});
  $('inv-filter-from').addEventListener('change',function(){filters.from=this.value;$('inv-filter-period').value='all';renderInvoiceList();});
  $('inv-filter-to').addEventListener('change',function(){filters.to=this.value;$('inv-filter-period').value='all';renderInvoiceList();});
  // Signature modal
  initSignatureModal();
  $('btn-sig-clear').addEventListener('click',clearModalSignature);
  $('btn-sig-save').addEventListener('click',saveModalSignature);
  $('btn-sig-cancel').addEventListener('click',closeSignatureModal);
  // Stamp upload
  $('set-stamp-input').addEventListener('change',function(e){const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=ev=>{settings.stamp=ev.target.result;save('settings',settings);const p=$('set-stamp-preview');p.src=settings.stamp;p.classList.remove('hidden');$('btn-remove-stamp').classList.remove('hidden');};r.readAsDataURL(f);});
  // Settings & Backup
  $('btn-search-set-addr').addEventListener('click', () => openAddrSearch('set-addr'));
  $('btn-edit-settings').addEventListener('click', () => toggleSettingsEdit(true));
  $('btn-save-settings').addEventListener('click',saveSettings);
  $('backup-input').addEventListener('change',function(e){importBackup(e.target.files[0]);this.value='';});
  $('customer-csv-input').addEventListener('change',function(e){importCustomersCSV(e.target.files[0]);this.value='';});
  $('invoice-csv-input').addEventListener('change',function(e){importInvoicesCSV(e.target.files[0]);this.value='';});
  $('hometax-xls-input').addEventListener('change',function(e){importHometaxXLS(e.target.files[0]);this.value='';});
  // 화면 회전 시 서명 캔버스 리사이즈 (ResizeObserver가 주력, resize는 폴백)
  window.addEventListener('resize', debouncedResizeSig);
  // PWA
  if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  showPage('page-summary');
});
