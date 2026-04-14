// src/services/api.js
const BASE_URL = 'http://localhost:8080/api/v1';

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.message || 'Request failed');
  return json.data;
}

export const ownerApi = {
  list:   (params = {}) => request('/owners?' + new URLSearchParams(params)),
  getById:(id)          => request(`/owners/${id}`),
  create: (body)        => request('/owners',      { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body)    => request(`/owners/${id}`,{ method: 'PUT',  body: JSON.stringify(body) }),
  delete: (id)          => request(`/owners/${id}`,{ method: 'DELETE' }),
};

export const entityApi = {
  list:    (params = {}) => request('/entities?' + new URLSearchParams(params)),
  getById: (id)          => request(`/entities/${id}`),
  mapPins: (params = {}) => request('/entities/map-pins?' + new URLSearchParams(params)),
  create:  (body)        => request('/entities',       { method: 'POST', body: JSON.stringify(body) }),
  update:  (id, body)    => request(`/entities/${id}`, { method: 'PUT',  body: JSON.stringify(body) }),
  delete:  (id)          => request(`/entities/${id}`, { method: 'DELETE' }),
};

export const mappingApi = {
  byOwner:      (ownerId)       => request(`/mappings/by-owner/${ownerId}`),
  byEntity:     (entityId)      => request(`/mappings/by-entity/${entityId}`),
  create:       (body)          => request('/mappings', { method: 'POST', body: JSON.stringify(body) }),
  updateStatus: (mapId, status) => request(`/mappings/${mapId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  delete:       (mapId)         => request(`/mappings/${mapId}`, { method: 'DELETE' }),
};

export const categoryApi = {
  list:   ()     => request('/material-categories'),
  create: (body) => request('/material-categories', { method: 'POST', body: JSON.stringify(body) }),
};

export const materialApi = {
  list:     (params = {}) => request('/materials?' + new URLSearchParams(params)),
  summary:  ()            => request('/materials/summary'),
  lowStock: ()            => request('/materials/low-stock'),
  getById:  (id)          => request(`/materials/${id}`),
  create:   (body)        => request('/materials',       { method: 'POST',   body: JSON.stringify(body) }),
  update:   (id, body)    => request(`/materials/${id}`, { method: 'PUT',    body: JSON.stringify(body) }),
  delete:   (id)          => request(`/materials/${id}`, { method: 'DELETE' }),
};

export const txnApi = {
  list:   (params = {}) => request('/material-transactions?' + new URLSearchParams(params)),
  record: (body)        => request('/material-transactions', { method: 'POST', body: JSON.stringify(body) }),
};

export const configApi = {
  getMapsKey: () => request('/config/maps-key'),
};
