// src/app.js  –  Industry 4.0 Frontend (with Materials)
import { ownerApi, entityApi, mappingApi, materialApi, categoryApi, txnApi, configApi } from './services/api.js';

// ── State ──────────────────────────────────────────────────────────────────────
const state = {
  currentView: 'map', currentSubtab: 'inventory',
  entityPage: 0, ownerPage: 0, matPage: 0, txnPage: 0,
  entitySearch: '', entityType: '',
  ownerSearch: '',  ownerType: '',
  matSearch: '',    matType: '',  matStatus: 'active',
  txnType: '',
  addEntityType: 'farm', addOwnerType: 'organisation', addMatType: 'other',
  gmap: null, markers: [], infoWindow: null,
  owners: [], entities: [], categories: [],
};

// ── Helpers ────────────────────────────────────────────────────────────────────
const TYPE_ICONS   = { farm:'🌾', tea_garden:'🍃', orchard:'🍎', vineyard:'🍇', greenhouse:'🪴' };
const TYPE_COLORS  = { farm:'#EAF3DE', tea_garden:'#E1F5EE', orchard:'#FAEEDA', vineyard:'#FAECE7', greenhouse:'#E6F1FB' };
const STATUS_BADGE = { active:'b-green', inactive:'b-gray', pending:'b-amber', maintenance:'b-blue', discontinued:'b-gray' };
const ROLE_BADGE   = { primary_owner:'b-blue', co_owner:'b-teal', lessee:'b-amber', manager:'b-purple', custodian:'b-gray' };
const ROLE_LABEL   = { primary_owner:'Primary owner', co_owner:'Co-owner', lessee:'Lessee', manager:'Manager', custodian:'Custodian' };
const MAT_ICONS    = { seed:'🌱', fertiliser:'🌿', pesticide:'🧪', equipment:'🔧', packaging:'📦', consumable:'⛽', chemical:'⚗️', raw_material:'🪨', other:'📦' };
const MAT_BG       = { seed:'#E1F5EE', fertiliser:'#FAEEDA', pesticide:'#FAECE7', equipment:'#E6F1FB', packaging:'#EEEDFE', consumable:'#F1EFE8', chemical:'#FCEBEB', raw_material:'#F1EFE8', other:'#F1EFE8' };
const TXN_ICONS    = { inbound:'📥', outbound:'📤', adjustment:'🔧', transfer:'🔄', return_:'↩️', write_off:'🗑️' };
const TXN_DIR      = { inbound:'in', outbound:'out', adjustment:'adj', transfer:'out', return_:'in', write_off:'out' };

function initials(name) {
  return (name || '').split(' ').slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('');
}
function fmt(n, d = 2) {
  if (n == null) return '—';
  return Number(n).toLocaleString('en-IN', { maximumFractionDigits: d });
}
function fmtCurrency(n, currency = 'INR') {
  if (n == null) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(n);
}

// ── Navigation ─────────────────────────────────────────────────────────────────
function switchView(view) {
  state.currentView = view;
  document.querySelectorAll('.nav-item').forEach(el =>
    el.classList.toggle('active', el.dataset.view === view));
  document.querySelectorAll('.view').forEach(el =>
    el.classList.toggle('active', el.id === `view-${view}`));
  if (view === 'map')       { loadMapPins(); }
  if (view === 'entities')  { loadEntities(); }
  if (view === 'owners')    { loadOwners(); }
  if (view === 'mappings')  { loadMappings(); }
  if (view === 'materials') { loadMaterials(); loadMatStats(); }
}
document.querySelectorAll('.nav-item').forEach(btn =>
  btn.addEventListener('click', () => switchView(btn.dataset.view)));

// Sub-tabs
document.querySelectorAll('.subtab').forEach(btn => {
  btn.addEventListener('click', () => {
    state.currentSubtab = btn.dataset.subtab;
    document.querySelectorAll('.subtab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.subtab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`subpanel-${btn.dataset.subtab}`).classList.add('active');
    if (btn.dataset.subtab === 'transactions') loadTransactions();
    if (btn.dataset.subtab === 'low-stock')    loadLowStock();
    if (btn.dataset.subtab === 'inventory')    loadMaterials();
  });
});

// ── Google Maps ────────────────────────────────────────────────────────────────
async function initMap() {
  try {
    const { apiKey } = await configApi.getMapsKey();
    await loadGoogleMapsScript(apiKey);
    createMap();
    loadMapPins();
    setApiStatus(true);
  } catch (e) {
    document.getElementById('map-container').innerHTML =
      `<div style="display:flex;align-items:center;justify-content:center;height:100%;background:#f0f0ee;color:#888;font-size:14px;flex-direction:column;gap:8px">
        <div style="font-size:32px">🗺️</div>
        <div>Set GOOGLE_MAPS_API_KEY to enable map</div>
        <div style="font-size:12px">Backend: http://localhost:8080</div></div>`;
    setApiStatus(false);
    loadMapPins();
  }
}
function loadGoogleMapsScript(apiKey) {
  return new Promise((resolve, reject) => {
    if (window.google?.maps) { resolve(); return; }
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}`;
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}
function createMap() {
  state.gmap = new google.maps.Map(document.getElementById('map-container'), {
    center: { lat: 22.5, lng: 82 }, zoom: 5, mapTypeId: 'terrain',
    styles: [{ featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] }],
    streetViewControl: false,
  });
  state.infoWindow = new google.maps.InfoWindow();
}
async function loadMapPins() {
  const params = {};
  const t = document.getElementById('map-filter-type')?.value;
  const s = document.getElementById('map-filter-status')?.value;
  if (t) params.entityType = t;
  if (s) params.status = s;
  try {
    const pins = await entityApi.mapPins(params);
    if (!state.gmap) return;
    state.markers.forEach(m => m.setMap(null));
    state.markers = [];
    pins.forEach(pin => {
      const marker = new google.maps.Marker({
        position: { lat: parseFloat(pin.latitude), lng: parseFloat(pin.longitude) },
        map: state.gmap,
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 10,
                fillColor: TYPE_COLORS[pin.entityType] || '#E6F1FB',
                fillOpacity: 1, strokeColor: '#333', strokeWeight: 1.5 },
        title: pin.name,
      });
      marker.addListener('click', () => openEntityInfoPanel(pin.entityId));
      state.markers.push(marker);
    });
  } catch(e) { console.error('Map pins:', e); }
}
async function openEntityInfoPanel(entityId) {
  const panel = document.getElementById('map-info-panel');
  panel.classList.add('open');
  document.getElementById('map-info-content').innerHTML = '<div style="padding:20px;color:#888;font-size:13px">Loading…</div>';
  try {
    const e = await entityApi.getById(entityId);
    const ownersHtml = (e.owners || []).map(o => `
      <div class="owner-chip">
        <div class="avatar ${o.ownerType === 'organisation' ? 'av-org' : 'av-ind'}" style="width:28px;height:28px;font-size:10px">${initials(o.displayName)}</div>
        <div><div style="font-size:12px;font-weight:500">${o.displayName}</div>
        <div style="font-size:11px;color:var(--text-2)">${ROLE_LABEL[o.role] || o.role}${o.ownershipPct ? ' · ' + o.ownershipPct + '%' : ''}</div></div>
      </div>`).join('');
    const propsHtml = (e.properties || []).map(p =>
      `<div class="info-row"><span class="info-label">${p.label}${p.unit ? ' (' + p.unit + ')' : ''}</span><span class="info-value">${p.value ?? '—'}</span></div>`).join('');
    document.getElementById('map-info-content').innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
        <div style="font-size:24px">${TYPE_ICONS[e.entityType] || '🌿'}</div>
        <div><div class="info-entity-name">${e.name}</div>
        <div style="display:flex;gap:6px;margin-top:3px">
          <span class="badge ${STATUS_BADGE[e.status] || 'b-gray'}">${e.status}</span>
          <span class="mono-chip">${e.sku}</span></div></div>
      </div>
      <div class="info-section">Location</div>
      <div class="info-row"><span class="info-label">Coordinates</span><span class="info-value">${e.latitude}, ${e.longitude}</span></div>
      ${e.district ? `<div class="info-row"><span class="info-label">District</span><span class="info-value">${e.district}</span></div>` : ''}
      ${e.stateProvince ? `<div class="info-row"><span class="info-label">State</span><span class="info-value">${e.stateProvince}</span></div>` : ''}
      ${e.totalAreaHa ? `<div class="info-row"><span class="info-label">Area</span><span class="info-value">${e.totalAreaHa} ha</span></div>` : ''}
      ${e.owners?.length ? `<div class="info-section">Owners</div>${ownersHtml}` : ''}
      ${e.properties?.length ? `<div class="info-section">Properties</div>${propsHtml}` : ''}`;
  } catch(e) {
    document.getElementById('map-info-content').innerHTML = `<div style="color:red;font-size:13px">Error: ${e.message}</div>`;
  }
}
window.closeInfoPanel = () => document.getElementById('map-info-panel').classList.remove('open');
document.getElementById('map-filter-type')?.addEventListener('change', loadMapPins);
document.getElementById('map-filter-status')?.addEventListener('change', loadMapPins);

// ── Entities ───────────────────────────────────────────────────────────────────
async function loadEntities() {
  const g = document.getElementById('entity-grid');
  g.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const p = { page: state.entityPage, size: 12 };
    if (state.entitySearch) p.search = state.entitySearch;
    if (state.entityType)   p.entityType = state.entityType;
    const r = await entityApi.list(p);
    state.entities = r.content || [];
    if (!r.content?.length) { g.innerHTML = '<div class="empty-state"><div class="empty-icon">🌿</div><div class="empty-title">No entities</div></div>'; return; }
    g.innerHTML = r.content.map(e => `
      <div class="card" onclick="openEntityInfoPanel(${e.entityId});switchView('map')">
        <div class="card-header">
          <div class="card-icon" style="background:${TYPE_COLORS[e.entityType]||'#f0f0f0'}">${TYPE_ICONS[e.entityType]||'🌿'}</div>
          <div><div class="card-title">${e.name}</div><div class="card-sub">${[e.district,e.stateProvince,e.country].filter(Boolean).join(', ')}</div></div>
        </div>
        <div class="card-footer">
          <div style="display:flex;gap:5px"><span class="badge ${STATUS_BADGE[e.status]||'b-gray'}">${e.status}</span><span class="mono-chip">${e.sku}</span></div>
          <button class="btn-danger" onclick="event.stopPropagation();deleteEntity(${e.entityId})">Delete</button>
        </div>
      </div>`).join('');
    renderPagination('entity', r);
  } catch(e) { g.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><div class="empty-title">${e.message}</div></div>`; }
}
window.deleteEntity = async id => {
  if (!confirm('Delete this entity?')) return;
  try { await entityApi.delete(id); showToast('Entity deleted'); loadEntities(); loadMapPins(); }
  catch(e) { showToast(e.message, true); }
};
let etimer;
document.getElementById('entity-search')?.addEventListener('input', e => {
  clearTimeout(etimer); etimer = setTimeout(() => { state.entitySearch = e.target.value; state.entityPage = 0; loadEntities(); }, 300);
});
document.getElementById('entity-filter-type')?.addEventListener('change', e => {
  state.entityType = e.target.value; state.entityPage = 0; loadEntities();
});

// ── Owners ─────────────────────────────────────────────────────────────────────
async function loadOwners() {
  const g = document.getElementById('owner-grid');
  g.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const p = { page: state.ownerPage, size: 12 };
    if (state.ownerSearch) p.search = state.ownerSearch;
    if (state.ownerType)   p.ownerType = state.ownerType;
    const r = await ownerApi.list(p);
    state.owners = r.content || [];
    if (!r.content?.length) { g.innerHTML = '<div class="empty-state"><div class="empty-icon">🏢</div><div class="empty-title">No owners</div></div>'; return; }
    g.innerHTML = r.content.map(o => `
      <div class="card">
        <div class="card-header">
          <div class="avatar ${o.ownerType==='organisation'?'av-org':'av-ind'}">${initials(o.displayName)}</div>
          <div><div class="card-title">${o.displayName}</div><div class="card-sub">${o.email||'—'}</div></div>
        </div>
        <div class="card-footer">
          <div style="display:flex;gap:5px">
            <span class="badge ${o.ownerType==='organisation'?'b-blue':'b-purple'}">${o.ownerType}</span>
            <span class="badge b-gray">${o.entityCount} entit${o.entityCount===1?'y':'ies'}</span>
          </div>
          <button class="btn-danger" onclick="deleteOwner(${o.ownerId})">Delete</button>
        </div>
      </div>`).join('');
    renderPagination('owner', r);
  } catch(e) { g.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><div class="empty-title">${e.message}</div></div>`; }
}
window.deleteOwner = async id => {
  if (!confirm('Delete this owner?')) return;
  try { await ownerApi.delete(id); showToast('Owner deleted'); loadOwners(); }
  catch(e) { showToast(e.message, true); }
};
let otimer;
document.getElementById('owner-search')?.addEventListener('input', e => {
  clearTimeout(otimer); otimer = setTimeout(() => { state.ownerSearch = e.target.value; state.ownerPage = 0; loadOwners(); }, 300);
});
document.getElementById('owner-filter-type')?.addEventListener('change', e => {
  state.ownerType = e.target.value; state.ownerPage = 0; loadOwners();
});

// ── Mappings ───────────────────────────────────────────────────────────────────
async function loadMappings() {
  const list = document.getElementById('mapping-list');
  list.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const [er, or] = await Promise.all([entityApi.list({ size: 100 }), ownerApi.list({ size: 100 })]);
    state.entities = er.content || [];
    state.owners   = or.content || [];
    const all = []; const seen = new Set();
    for (const e of state.entities) {
      const maps = await mappingApi.byEntity(e.entityId);
      maps.forEach(m => { if (!seen.has(m.mapId)) { seen.add(m.mapId); all.push(m); } });
    }
    if (!all.length) { list.innerHTML = '<div class="empty-state"><div class="empty-icon">🔗</div><div class="empty-title">No mappings yet</div></div>'; return; }
    list.innerHTML = all.map(m => `
      <div class="mapping-card">
        <div class="mapping-connector">
          <div class="mc-owner">
            <div class="avatar ${m.owner.ownerType==='organisation'?'av-org':'av-ind'}" style="width:30px;height:30px;font-size:10px;margin-bottom:4px">${initials(m.owner.displayName)}</div>
            <div class="mc-name">${m.owner.displayName}</div><div class="mc-sub">${m.owner.ownerType}</div>
          </div>
          <div class="mc-arrow">→</div>
          <div class="mc-entity">
            <div style="font-size:18px;margin-bottom:2px">${TYPE_ICONS[m.entity.entityType]||'🌿'}</div>
            <div class="mc-name">${m.entity.name}</div><div class="mc-sub mono-chip">${m.entity.sku}</div>
          </div>
        </div>
        <div class="mc-meta">
          <span class="badge ${ROLE_BADGE[m.role]||'b-gray'}">${ROLE_LABEL[m.role]||m.role}</span>
          ${m.ownershipPct != null ? `<div style="display:flex;align-items:center;gap:5px"><div class="pct-bar-wrap"><div class="pct-bar" style="width:${m.ownershipPct}%"></div></div><span style="font-size:11px;color:var(--text-3)">${m.ownershipPct}%</span></div>` : ''}
          ${m.effectiveTo ? `<span class="badge b-amber" style="font-size:10px">Until ${m.effectiveTo}</span>` : '<span class="badge b-green" style="font-size:10px">Ongoing</span>'}
          <button class="btn-danger" onclick="deleteMapping(${m.mapId})">Remove</button>
        </div>
      </div>`).join('');
  } catch(e) { list.innerHTML = `<div style="padding:20px;color:red;font-size:13px">${e.message}</div>`; }
}
window.deleteMapping = async id => {
  if (!confirm('Remove mapping?')) return;
  try { await mappingApi.delete(id); showToast('Mapping removed'); loadMappings(); }
  catch(e) { showToast(e.message, true); }
};

// ── Materials ──────────────────────────────────────────────────────────────────
async function loadMatStats() {
  try {
    const s = await materialApi.summary();
    document.getElementById('sp-total').innerHTML = `<strong>${s.totalMaterials}</strong> materials`;
    document.getElementById('sp-value').innerHTML = `Stock value <strong>${fmtCurrency(s.totalStockValue)}</strong>`;
    document.getElementById('sp-low').innerHTML   = `<strong>${s.lowStockCount}</strong> low stock`;
    document.getElementById('sp-out').innerHTML   = `<strong>${s.outOfStockCount}</strong> out of stock`;
  } catch(e) { console.warn('Stats:', e); }
}

async function loadMaterials() {
  const g = document.getElementById('material-grid');
  g.innerHTML = '<div class="loading">Loading materials…</div>';
  try {
    const p = { page: state.matPage, size: 12, status: state.matStatus };
    if (state.matSearch) p.search = state.matSearch;
    if (state.matType)   p.type   = state.matType;
    const r = await materialApi.list(p);
    if (!r.content?.length) {
      g.innerHTML = '<div class="empty-state"><div class="empty-icon">📦</div><div class="empty-title">No materials found</div><div>Add your first material using the button above.</div></div>';
      document.getElementById('material-pagination').innerHTML = '';
      return;
    }
    g.innerHTML = r.content.map(m => renderMatCard(m)).join('');
    renderPagination('material', r);
  } catch(e) { g.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><div class="empty-title">${e.message}</div></div>`; }
}

function renderMatCard(m) {
  const max    = parseFloat(m.maxStockLevel) || parseFloat(m.minStockLevel) * 3 || 100;
  const pct    = Math.min(100, Math.round((parseFloat(m.currentStock) / max) * 100));
  const isLow  = m.lowStock && parseFloat(m.currentStock) > 0;
  const isOut  = parseFloat(m.currentStock) === 0;
  const barCls = isOut ? 'crit' : isLow ? 'warn' : 'ok';
  const cardCls = isOut ? 'mat-card out-stock' : isLow ? 'mat-card low-stock' : 'mat-card';
  return `
    <div class="${cardCls}">
      <div class="mat-card-head">
        <div class="mat-type-icon" style="background:${MAT_BG[m.materialType]||'#f1f0ed'}">${MAT_ICONS[m.materialType]||'📦'}</div>
        <div style="flex:1;min-width:0">
          <div class="mat-name">${m.name}</div>
          <div class="mat-code">${m.materialCode}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px">
          ${m.categoryName ? `<span class="badge" style="background:${m.categoryColor||'#eee'}22;color:${m.categoryColor||'#888'};border:0.5px solid ${m.categoryColor||'#ccc'}44">${m.categoryName}</span>` : ''}
          ${isOut ? '<span class="badge b-coral">Out of stock</span>' : isLow ? '<span class="badge b-amber">Low stock</span>' : ''}
        </div>
      </div>
      <div class="stock-bar-wrap"><div class="stock-bar ${barCls}" style="width:${pct}%"></div></div>
      <div class="mat-stock-row">
        <span>Stock: <span class="mat-stock-val">${fmt(m.currentStock)} ${m.uom}</span></span>
        <span>Min: ${fmt(m.minStockLevel)} ${m.uom}</span>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:0.5px solid var(--border)">
        <div style="font-size:12px;color:var(--text-2)">
          ${m.unitCost ? fmtCurrency(m.unitCost, m.currency) + ' / ' + m.uom : ''}
          ${m.supplierName ? ' · ' + m.supplierName : ''}
        </div>
        <div style="display:flex;gap:5px">
          <button class="btn-ghost" style="padding:4px 8px;font-size:11px" onclick="quickStockIn(${m.materialId},'${m.uom}')">+ Stock</button>
          <button class="btn-danger" onclick="deleteMaterial(${m.materialId})">Del</button>
        </div>
      </div>
    </div>`;
}

async function loadLowStock() {
  const g = document.getElementById('low-stock-grid');
  g.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const items = await materialApi.lowStock();
    if (!items.length) { g.innerHTML = '<div class="empty-state"><div class="empty-icon">✅</div><div class="empty-title">All stocks are healthy</div></div>'; return; }
    g.innerHTML = items.map(m => renderMatCard(m)).join('');
  } catch(e) { g.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><div class="empty-title">${e.message}</div></div>`; }
}

async function loadTransactions() {
  const list = document.getElementById('txn-list');
  list.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const p = { page: state.txnPage, size: 20 };
    if (state.txnType) p.txnType = state.txnType;
    const r = await txnApi.list(p);
    if (!r.content?.length) { list.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><div class="empty-title">No transactions yet</div></div>'; return; }
    list.innerHTML = r.content.map(t => {
      const dir = TXN_DIR[t.txnType] || 'adj';
      const sign = dir === 'in' ? '+' : dir === 'out' ? '−' : '=';
      return `
        <div class="txn-row">
          <div class="txn-icon" style="background:${dir==='in'?'#EAF3DE':dir==='out'?'#FAECE7':'#E6F1FB'}">${TXN_ICONS[t.txnType]||'📋'}</div>
          <div class="txn-info">
            <div class="txn-material">${t.materialName} <span class="mono-chip">${t.materialCode}</span></div>
            <div class="txn-meta">${t.txnDate} ${t.referenceNo ? '· ' + t.referenceNo : ''} ${t.entityName ? '· ' + t.entityName : ''} ${t.notes ? '· ' + t.notes : ''}</div>
          </div>
          <div class="txn-qty-col">
            <div class="txn-qty ${dir}">${sign}${fmt(t.quantity)} ${t.uom}</div>
            ${t.totalCost ? `<div class="txn-cost">${fmtCurrency(t.totalCost)}</div>` : ''}
          </div>
          <span class="badge ${dir==='in'?'b-green':dir==='out'?'b-coral':'b-blue'}">${t.txnType.replace('_',' ')}</span>
        </div>`;
    }).join('');
    renderPagination('txn', r);
  } catch(e) { list.innerHTML = `<div style="padding:20px;color:red;font-size:13px">${e.message}</div>`; }
}

document.getElementById('txn-filter-type')?.addEventListener('change', e => {
  state.txnType = e.target.value; state.txnPage = 0; loadTransactions();
});

// Quick inbound shortcut from mat card
window.quickStockIn = async (matId, uom) => {
  const qty = prompt(`Enter quantity to add (${uom}):`);
  if (!qty || isNaN(qty) || Number(qty) <= 0) return;
  try {
    await txnApi.record({ materialId: matId, txnType: 'inbound', quantity: parseFloat(qty), uom, txnDate: new Date().toISOString().slice(0, 10) });
    showToast('Stock updated');
    loadMaterials(); loadMatStats();
  } catch(e) { showToast(e.message, true); }
};

window.deleteMaterial = async id => {
  if (!confirm('Delete this material?')) return;
  try { await materialApi.delete(id); showToast('Material deleted'); loadMaterials(); loadMatStats(); }
  catch(e) { showToast(e.message, true); }
};

let mtimer;
document.getElementById('mat-search')?.addEventListener('input', e => {
  clearTimeout(mtimer); mtimer = setTimeout(() => { state.matSearch = e.target.value; state.matPage = 0; loadMaterials(); }, 300);
});
document.getElementById('mat-filter-type')?.addEventListener('change', e => {
  state.matType = e.target.value; state.matPage = 0; loadMaterials();
});
document.getElementById('mat-filter-status')?.addEventListener('change', e => {
  state.matStatus = e.target.value; state.matPage = 0; loadMaterials();
});

// ── Pagination ─────────────────────────────────────────────────────────────────
function renderPagination(type, paged) {
  const container = document.getElementById(`${type}-pagination`);
  if (!container || paged.totalPages <= 1) { if (container) container.innerHTML = ''; return; }
  const page = paged.page, total = paged.totalPages;
  let html = `<button class="page-btn" ${page===0?'disabled':''} onclick="changePage('${type}',${page-1})">← Prev</button>`;
  for (let i = 0; i < total; i++) {
    if (i === 0 || i === total-1 || Math.abs(i-page) <= 1) {
      html += `<button class="page-btn ${i===page?'active':''}" onclick="changePage('${type}',${i})">${i+1}</button>`;
    } else if (Math.abs(i-page) === 2) html += `<span style="color:var(--text-3)">…</span>`;
  }
  html += `<button class="page-btn" ${page===total-1?'disabled':''} onclick="changePage('${type}',${page+1})">Next →</button>`;
  container.innerHTML = html;
}
window.changePage = (type, page) => {
  if (type === 'entity')   { state.entityPage = page; loadEntities(); }
  if (type === 'owner')    { state.ownerPage  = page; loadOwners(); }
  if (type === 'material') { state.matPage    = page; loadMaterials(); }
  if (type === 'txn')      { state.txnPage    = page; loadTransactions(); }
};

// ── Modals ─────────────────────────────────────────────────────────────────────
window.openModal = async id => {
  document.getElementById(id).classList.add('open');
  if (id === 'modal-add-mapping')  { await populateMappingSelects(); }
  if (id === 'modal-add-material') { await populateMatCategories(); await populateMatEntities(); }
  if (id === 'modal-record-txn')   { await populateTxnSelects(); }
};
window.closeModal = id => document.getElementById(id).classList.remove('open');
document.querySelectorAll('.modal-overlay').forEach(o =>
  o.addEventListener('click', e => { if (e.target === o) o.classList.remove('open'); }));

// Entity type pills
document.querySelectorAll('#entity-type-pills .pill').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#entity-type-pills .pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); state.addEntityType = btn.dataset.type; autoGenSku();
  });
});

// Owner type pills
document.querySelectorAll('#owner-type-pills .pill').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#owner-type-pills .pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); state.addOwnerType = btn.dataset.type;
    document.getElementById('o-regno-label').textContent =
      btn.dataset.type === 'organisation' ? 'Registration no. (CIN/GST)' : 'National ID (PAN/Aadhaar)';
  });
});

// SKU generators
function autoGenSku() {
  const pre = { farm:'FM', tea_garden:'TG', orchard:'OR', vineyard:'VY', greenhouse:'GH' };
  const n = String(Math.floor(Math.random()*900)+100);
  const a = String.fromCharCode(65+Math.floor(Math.random()*26)) + String.fromCharCode(65+Math.floor(Math.random()*26));
  document.getElementById('e-sku').value = `${pre[state.addEntityType]||'EN'}-${a}${n}`;
}
document.getElementById('auto-sku-btn')?.addEventListener('click', autoGenSku);

function autoGenMatCode() {
  const pre = { seed:'SEED', fertiliser:'FERT', pesticide:'PEST', equipment:'EQUIP', packaging:'PKG', consumable:'CONS', chemical:'CHEM', raw_material:'RAW', other:'MAT' };
  const n = String(Math.floor(Math.random()*900)+100);
  document.getElementById('mat-code').value = `MAT-${pre[state.addMatType]||'MAT'}-${n}`;
}
document.getElementById('auto-mat-code-btn')?.addEventListener('click', autoGenMatCode);
document.getElementById('mat-type')?.addEventListener('change', e => { state.addMatType = e.target.value; });

// Populate categories for Add Material
async function populateMatCategories() {
  try {
    if (!state.categories.length) state.categories = await categoryApi.list();
    const sel = document.getElementById('mat-category');
    sel.innerHTML = '<option value="">— select category —</option>' +
      state.categories.map(c => `<option value="${c.categoryId}">${c.parentName ? c.parentName + ' › ' : ''}${c.name}</option>`).join('');
  } catch(e) { console.warn('Categories:', e); }
}

async function populateMatEntities() {
  try {
    if (!state.entities.length) { const r = await entityApi.list({ size: 100 }); state.entities = r.content || []; }
    const sel = document.getElementById('mat-entity');
    sel.innerHTML = '<option value="">— none —</option>' +
      state.entities.map(e => `<option value="${e.entityId}">${TYPE_ICONS[e.entityType]||'🌿'} ${e.name}</option>`).join('');
  } catch(e) { console.warn('Entities:', e); }
}

async function populateTxnSelects() {
  try {
    const [mr, er] = await Promise.all([
      materialApi.list({ size: 100, status: 'active' }),
      entityApi.list({ size: 100 }),
    ]);
    document.getElementById('txn-material').innerHTML =
      '<option value="">— select material —</option>' +
      (mr.content || []).map(m => `<option value="${m.materialId}">${m.name} (${m.materialCode}) · ${fmt(m.currentStock)} ${m.uom}</option>`).join('');
    document.getElementById('txn-entity').innerHTML =
      '<option value="">— optional —</option>' +
      (er.content || []).map(e => `<option value="${e.entityId}">${TYPE_ICONS[e.entityType]||'🌿'} ${e.name}</option>`).join('');
    // default date to today
    document.getElementById('txn-date').value = new Date().toISOString().slice(0, 10);
  } catch(e) { console.warn('Txn selects:', e); }
}

async function populateMappingSelects() {
  try {
    if (!state.owners.length)   { const r = await ownerApi.list({ size: 100 });   state.owners   = r.content || []; }
    if (!state.entities.length) { const r = await entityApi.list({ size: 100 }); state.entities = r.content || []; }
    document.getElementById('m-owner').innerHTML  = '<option value="">— select owner —</option>' +
      state.owners.map(o => `<option value="${o.ownerId}">${o.displayName}</option>`).join('');
    document.getElementById('m-entity').innerHTML = '<option value="">— select entity —</option>' +
      state.entities.map(e => `<option value="${e.entityId}">${TYPE_ICONS[e.entityType]||'🌿'} ${e.name} (${e.sku})</option>`).join('');
  } catch(e) { console.warn('Mapping selects:', e); }
}

// Save handlers
document.getElementById('save-entity-btn')?.addEventListener('click', async () => {
  const name = document.getElementById('e-name').value.trim();
  const sku  = document.getElementById('e-sku').value.trim();
  const lat  = document.getElementById('e-lat').value;
  const lng  = document.getElementById('e-lng').value;
  if (!name || !sku || !lat || !lng) { showToast('Name, SKU, Latitude and Longitude are required', true); return; }
  try {
    await entityApi.create({ sku, entityType: state.addEntityType, name, latitude: parseFloat(lat), longitude: parseFloat(lng),
      totalAreaHa: document.getElementById('e-area').value ? parseFloat(document.getElementById('e-area').value) : null,
      district: document.getElementById('e-district').value.trim()||null,
      stateProvince: document.getElementById('e-state').value.trim()||null,
      country: document.getElementById('e-country').value.trim()||'India',
      status: document.getElementById('e-status').value });
    showToast('Entity created'); closeModal('modal-add-entity');
    ['e-name','e-sku','e-lat','e-lng','e-area','e-district','e-state'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    document.getElementById('e-country').value = 'India';
    if (state.currentView === 'entities') loadEntities();
    if (state.currentView === 'map') loadMapPins();
  } catch(e) { showToast(e.message, true); }
});

document.getElementById('save-owner-btn')?.addEventListener('click', async () => {
  const name = document.getElementById('o-name').value.trim();
  if (!name) { showToast('Display name is required', true); return; }
  try {
    await ownerApi.create({ ownerType: state.addOwnerType, displayName: name,
      email: document.getElementById('o-email').value.trim()||null,
      phone: document.getElementById('o-phone').value.trim()||null,
      registrationNo: document.getElementById('o-regno').value.trim()||null,
      country: document.getElementById('o-country').value.trim()||'India',
      status: document.getElementById('o-status').value });
    showToast('Owner created'); closeModal('modal-add-owner');
    ['o-name','o-email','o-phone','o-regno'].forEach(id => { document.getElementById(id).value = ''; });
    if (state.currentView === 'owners') loadOwners();
  } catch(e) { showToast(e.message, true); }
});

document.getElementById('save-mapping-btn')?.addEventListener('click', async () => {
  const ownerId  = parseInt(document.getElementById('m-owner').value);
  const entityId = parseInt(document.getElementById('m-entity').value);
  if (!ownerId || !entityId) { showToast('Select both owner and entity', true); return; }
  try {
    await mappingApi.create({ ownerId, entityId, role: document.getElementById('m-role').value,
      ownershipPct: document.getElementById('m-pct').value ? parseFloat(document.getElementById('m-pct').value) : null,
      effectiveFrom: document.getElementById('m-from').value || null,
      effectiveTo:   document.getElementById('m-to').value   || null });
    showToast('Mapping created'); closeModal('modal-add-mapping');
    ['m-pct','m-from','m-to'].forEach(id => { document.getElementById(id).value = ''; });
    if (state.currentView === 'mappings') loadMappings();
  } catch(e) { showToast(e.message, true); }
});

document.getElementById('save-material-btn')?.addEventListener('click', async () => {
  const name = document.getElementById('mat-name').value.trim();
  const code = document.getElementById('mat-code').value.trim();
  const type = document.getElementById('mat-type').value;
  const uom  = document.getElementById('mat-uom').value;
  if (!name || !code) { showToast('Name and code are required', true); return; }
  try {
    await materialApi.create({
      name, materialCode: code, materialType: type, uom,
      description:     document.getElementById('mat-desc').value.trim()||null,
      categoryId:      document.getElementById('mat-category').value ? parseInt(document.getElementById('mat-category').value) : null,
      currentStock:    document.getElementById('mat-stock').value  ? parseFloat(document.getElementById('mat-stock').value)  : 0,
      minStockLevel:   document.getElementById('mat-min').value    ? parseFloat(document.getElementById('mat-min').value)    : 0,
      maxStockLevel:   document.getElementById('mat-max').value    ? parseFloat(document.getElementById('mat-max').value)    : null,
      reorderQty:      document.getElementById('mat-reorder').value ? parseFloat(document.getElementById('mat-reorder').value) : null,
      unitCost:        document.getElementById('mat-cost').value   ? parseFloat(document.getElementById('mat-cost').value)   : null,
      supplierName:    document.getElementById('mat-supplier').value.trim()||null,
      supplierContact: document.getElementById('mat-supplier-contact').value.trim()||null,
      leadTimeDays:    document.getElementById('mat-lead').value   ? parseInt(document.getElementById('mat-lead').value)     : null,
      entityId:        document.getElementById('mat-entity').value ? parseInt(document.getElementById('mat-entity').value)   : null,
      isHazardous:     document.getElementById('mat-hazardous').checked,
      requiresColdChain: document.getElementById('mat-coldchain').checked,
    });
    showToast('Material created'); closeModal('modal-add-material');
    ['mat-name','mat-code','mat-desc','mat-stock','mat-min','mat-max','mat-reorder','mat-cost','mat-supplier','mat-supplier-contact','mat-lead'].forEach(id => { document.getElementById(id).value = ''; });
    document.getElementById('mat-hazardous').checked = false;
    document.getElementById('mat-coldchain').checked = false;
    if (state.currentView === 'materials') { loadMaterials(); loadMatStats(); }
  } catch(e) { showToast(e.message, true); }
});

document.getElementById('save-txn-btn')?.addEventListener('click', async () => {
  const matId = parseInt(document.getElementById('txn-material').value);
  const qty   = document.getElementById('txn-qty').value;
  const date  = document.getElementById('txn-date').value;
  const uom   = document.getElementById('txn-uom').value.trim();
  if (!matId || !qty || !date) { showToast('Material, quantity and date are required', true); return; }
  try {
    await txnApi.record({
      materialId:  matId,
      txnType:     document.getElementById('txn-type').value,
      quantity:    parseFloat(qty),
      uom:         uom || 'kg',
      unitCost:    document.getElementById('txn-cost').value ? parseFloat(document.getElementById('txn-cost').value) : null,
      referenceNo: document.getElementById('txn-ref').value.trim()||null,
      notes:       document.getElementById('txn-notes').value.trim()||null,
      txnDate:     date,
      entityId:    document.getElementById('txn-entity').value ? parseInt(document.getElementById('txn-entity').value) : null,
    });
    showToast('Stock movement recorded'); closeModal('modal-record-txn');
    ['txn-qty','txn-cost','txn-ref','txn-notes'].forEach(id => { document.getElementById(id).value = ''; });
    if (state.currentView === 'materials') { loadMaterials(); loadMatStats(); if (state.currentSubtab === 'transactions') loadTransactions(); }
  } catch(e) { showToast(e.message, true); }
});

// ── API Status ─────────────────────────────────────────────────────────────────
function setApiStatus(online) {
  const dot  = document.querySelector('.status-dot');
  const text = document.getElementById('api-status-text');
  dot.classList.toggle('online',  online);
  dot.classList.toggle('offline', !online);
  text.textContent = online ? 'API connected' : 'API offline';
}

// ── Toast ──────────────────────────────────────────────────────────────────────
function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.toggle('error', isError); t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2800);
}

// ── Boot ───────────────────────────────────────────────────────────────────────
window.openEntityInfoPanel = openEntityInfoPanel;
window.switchView = switchView;
initMap();
