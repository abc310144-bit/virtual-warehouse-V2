const { useState, useEffect, useMemo, useCallback } = React;
const {
  Layout, Menu, Button, Checkbox, DatePicker, Input, InputNumber, Select, Table, ConfigProvider,
  Modal, Drawer, Form, Space, Switch, message, Radio, Tooltip, Tag,
} = antd;
const {
  UploadOutlined, DownloadOutlined, FilterOutlined, SettingOutlined,
  PlusOutlined, MinusOutlined, EditOutlined, DeleteOutlined, InfoCircleOutlined, CaretDownFilled,
  CloseOutlined, CheckOutlined,
} = icons;
const { Header, Sider, Content } = Layout;
const { RangePicker } = DatePicker;

dayjs.locale('zh-tw');

// ─── 常數 ───────────────────────────────────────────────────────────────────
const DEFAULT_FILTER = { viewMode: 'main', l2Id: null, l3Id: null };
const EMPTY_ACCEPTANCE_FORM = {
  use_tier_ratio: false,
  flat_value: '',
  tier_0_30: '',
  tier_31_90: '',
  tier_91_365: '',
  tier_366_plus: '',
};

function normalizeAcceptanceSettings(form) {
  if (!form) return undefined;
  if (form.use_tier_ratio) {
    const tier_0_30 = form.tier_0_30?.trim() || undefined;
    const tier_31_90 = form.tier_31_90?.trim() || undefined;
    const tier_91_365 = form.tier_91_365?.trim() || undefined;
    const tier_366_plus = form.tier_366_plus?.trim() || undefined;
    if (!tier_0_30 && !tier_31_90 && !tier_91_365 && !tier_366_plus) return undefined;
    return { use_tier_ratio: true, tier_0_30, tier_31_90, tier_91_365, tier_366_plus };
  }
  const flat_value = form.flat_value?.trim() || undefined;
  if (!flat_value) return undefined;
  return { use_tier_ratio: false, flat_value };
}
function formatAcceptanceSummary(settings) {
  if (!settings) return '-';
  if (settings.use_tier_ratio) {
    const parts = [settings.tier_0_30, settings.tier_31_90, settings.tier_91_365, settings.tier_366_plus].filter(Boolean);
    return parts.length > 0 ? parts.join('｜') : '-';
  }
  return settings.flat_value || '-';
}
function isAcceptanceConfigured(form) {
  return normalizeAcceptanceSettings(form) !== undefined;
}
function getMissingAcceptanceScopeLabels(values) {
  const missing = [];
  if (!isAcceptanceConfigured(values.acceptance_domestic)) missing.push('國內商品');
  if (!isAcceptanceConfigured(values.acceptance_foreign)) missing.push('國外商品');
  return missing;
}
function getByPath(obj, path) {
  return path.reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}
function createEmptyL3AcceptanceFormRow() {
  return {
    _rowKey: `l3-acc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    l3_channel_id: undefined,
    acceptance_domestic: { ...EMPTY_ACCEPTANCE_FORM },
    acceptance_foreign: { ...EMPTY_ACCEPTANCE_FORM },
  };
}
function channelHasL3AcceptanceOverride(channel) {
  return Boolean(channel.acceptance_domestic || channel.acceptance_foreign);
}
function toL3AcceptanceFormRows(channels) {
  const rows = channels.filter(channelHasL3AcceptanceOverride).map((channel) => ({
    _rowKey: channel.id,
    l3_channel_id: channel.id,
    acceptance_domestic: toFormAcceptance(channel.acceptance_domestic),
    acceptance_foreign: toFormAcceptance(channel.acceptance_foreign),
  }));
  return rows.length > 0 ? rows : [createEmptyL3AcceptanceFormRow()];
}
function normalizeL3AcceptanceRules(enabled, rows, selectedL3Ids) {
  if (!enabled) return [];
  const selected = new Set(selectedL3Ids);
  const seen = new Set();
  const result = [];
  for (const row of rows ?? []) {
    const id = row.l3_channel_id;
    if (!id || !selected.has(id) || seen.has(id)) continue;
    const acceptance_domestic = normalizeAcceptanceSettings(row.acceptance_domestic);
    const acceptance_foreign = normalizeAcceptanceSettings(row.acceptance_foreign);
    if (!acceptance_domestic && !acceptance_foreign) continue;
    seen.add(id);
    result.push({ l3_channel_id: id, acceptance_domestic, acceptance_foreign });
  }
  return result;
}
function confirmMissingAcceptance(values) {
  const missing = getMissingAcceptanceScopeLabels(values);
  if (missing.length === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    Modal.confirm({
      title: '允收天數未設定',
      content: (
        <div style={{ whiteSpace: 'pre-line' }}>
          {`目前尚未設定${missing.join('、')}的允收天數。`}
          {'\n\n'}
          商品若超過允收，商品不會自動回到總倉。
          {'\n\n'}
          是否仍要儲存？
        </div>
      ),
      okText: '仍要儲存',
      cancelText: '返回修改',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}
function toFormAcceptance(settings) {
  if (!settings) return { ...EMPTY_ACCEPTANCE_FORM };
  if (settings.use_tier_ratio) {
    return {
      use_tier_ratio: true,
      flat_value: '',
      tier_0_30: settings.tier_0_30 ?? '',
      tier_31_90: settings.tier_31_90 ?? '',
      tier_91_365: settings.tier_91_365 ?? '',
      tier_366_plus: settings.tier_366_plus ?? '',
    };
  }
  return {
    use_tier_ratio: false,
    flat_value: settings.flat_value ?? '',
    tier_0_30: '',
    tier_31_90: '',
    tier_91_365: '',
    tier_366_plus: '',
  };
}

// ─── Mock 資料（來源：standalone/hierarchySeed.js + 下方 store） ─────────────

const L2_STORE_KEY = 'vw-mock-l2-hubs';
const L3_STORE_KEY = 'vw-mock-l3-channels';
const MOCK_STORE_VERSION_KEY = 'vw-mock-store-version';
const MOCK_STORE_VERSION = '2026-09-02-remove-ungrouped';

function loadMockStore(key, initial) {
  try {
    if (localStorage.getItem(MOCK_STORE_VERSION_KEY) !== MOCK_STORE_VERSION) {
      localStorage.removeItem(L2_STORE_KEY);
      localStorage.removeItem(L3_STORE_KEY);
      localStorage.setItem(MOCK_STORE_VERSION_KEY, MOCK_STORE_VERSION);
    }
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    // ignore corrupted cache
  }
  return JSON.parse(JSON.stringify(initial));
}

function persistMockStores() {
  localStorage.setItem(L2_STORE_KEY, JSON.stringify(l2Store));
  localStorage.setItem(L3_STORE_KEY, JSON.stringify(l3Store));
}

let l2Store = loadMockStore(L2_STORE_KEY, INITIAL_L2_HUBS);
let l3Store = loadMockStore(L3_STORE_KEY, INITIAL_L3_CHANNELS);
const delay = (ms = 200) => new Promise((r) => setTimeout(r, ms));

function countL3(hubId) { return l3Store.filter((c) => c.l2_hub_id === hubId).length; }
function toListItem(hub) { return { ...hub, l3_channel_count: countL3(hub.id) }; }
function bindL3(hubId, ids, l3AcceptanceRules = []) {
  const ruleByChannelId = new Map((l3AcceptanceRules ?? []).map((rule) => [rule.l3_channel_id, rule]));
  l3Store = l3Store.map((c) => {
    if (ids.includes(c.id)) {
      const rule = ruleByChannelId.get(c.id);
      return {
        ...c,
        l2_hub_id: hubId,
        acceptance_domestic: rule?.acceptance_domestic,
        acceptance_foreign: rule?.acceptance_foreign,
      };
    }
    if (c.l2_hub_id === hubId && !ids.includes(c.id)) {
      return { ...c, l2_hub_id: null, acceptance_domestic: undefined, acceptance_foreign: undefined };
    }
    return c;
  });
}

function rowHasStock(row) {
  return (row.actualQty ?? 0) > 0 || (row.allocatableQty ?? 0) > 0;
}
function hasL2RemainingProducts(l2Id, rows = WAREHOUSE_PRODUCT_MOCK) {
  return rows.some((row) => row.l2Id === l2Id && rowHasStock(row));
}
const l3QuotaById = new Map();
for (const row of WAREHOUSE_PRODUCT_MOCK) {
  if (!row.l3Id) continue;
  const quota = l3QuotaById.get(row.l3Id) ?? { allocated_qty: 0, can_use_qty: 0 };
  quota.allocated_qty += row.actualQty;
  quota.can_use_qty += row.allocatableQty;
  l3QuotaById.set(row.l3Id, quota);
}

function withL3Quota(channel) {
  const quota = l3QuotaById.get(channel.id) ?? { allocated_qty: 0, can_use_qty: 0 };
  return { ...channel, ...quota };
}

function getChannelRemovalReason({ allocated_qty, can_use_qty }) {
  if (allocated_qty === 0) return null;
  if (can_use_qty > 0) return '仍有可配額，請先將其配回總倉。';
  return '配額全數由訂單預扣，請等訂單出貨或取消。';
}

function warnChannelRemovalBlocked(blockedChannels, isBatch) {
  const sections = [
    {
      description: '以下通路仍有可配額，請先將其配回總倉',
      channels: blockedChannels.filter((channel) => channel.can_use_qty > 0),
    },
    {
      description: '以下通路的配額全數由訂單預扣，請等訂單出貨或取消',
      channels: blockedChannels.filter((channel) => channel.can_use_qty === 0),
    },
  ];
  Modal.warning({
    title: isBatch ? '無法移除全部銷售通路' : '無法移除銷售通路',
    width: 560,
    content: (
      <div style={{ maxHeight: '40vh', overflowY: 'auto' }}>
        {sections.filter(({ channels }) => channels.length > 0).map(({ description, channels }) => (
          <section key={description}>
            <p style={{ marginBottom: 4 }}>{description}</p>
            <ul style={{ paddingInlineStart: 20 }}>
              {channels.map((channel) => <li key={channel.id}>{channel.name}</li>)}
            </ul>
          </section>
        ))}
      </div>
    ),
    okText: '確定',
  });
}

const api = {
  fetchL2Hubs: async () => { await delay(); return l2Store.map(toListItem); },
  fetchL3Channels: async () => { await delay(); return l3Store.map(withL3Quota); },
  createL2Hub: async (p) => {
    await delay();
    const name = p.name.trim();
    if (l2Store.some((h) => h.name === name)) return { success: false, error: { message: '通路分組名稱不可重複' } };
    const hub = {
      id: `l2-${Date.now()}`,
      name,
      acceptance_domestic: normalizeAcceptanceSettings(p.acceptance_domestic),
      acceptance_foreign: normalizeAcceptanceSettings(p.acceptance_foreign),
      status: p.status || 'active',
      created_at: new Date().toISOString(),
    };
    l2Store = [...l2Store, hub];
    bindL3(hub.id, p.l3_channel_ids ?? [], p.l3_acceptance_rules ?? []);
    persistMockStores();
    return { success: true, data: toListItem(hub) };
  },
  updateL2Hub: async (p) => {
    await delay();
    const idx = l2Store.findIndex((h) => h.id === p.id);
    if (idx === -1) return { success: false, error: { message: '找不到通路分組' } };
    const nextIds = p.l3_channel_ids ?? [];
    const blockedChannel = l3Store.find((channel) => channel.l2_hub_id === p.id
      && !nextIds.includes(channel.id) && getChannelRemovalReason(withL3Quota(channel)));
    if (blockedChannel) {
      const reason = getChannelRemovalReason(withL3Quota(blockedChannel));
      return { success: false, error: { message: `${blockedChannel.name}：${reason}` } };
    }
    const name = p.name.trim();
    if (l2Store.some((h) => h.name === name && h.id !== p.id)) return { success: false, error: { message: '通路分組名稱不可重複' } };
    l2Store[idx] = {
      ...l2Store[idx],
      name,
      acceptance_domestic: normalizeAcceptanceSettings(p.acceptance_domestic),
      acceptance_foreign: normalizeAcceptanceSettings(p.acceptance_foreign),
      status: p.status,
      updated_at: new Date().toISOString(),
    };
    bindL3(p.id, nextIds, p.l3_acceptance_rules ?? []);
    persistMockStores();
    return { success: true, data: toListItem(l2Store[idx]) };
  },
  deleteL2Hub: async (id) => {
    await delay();
    if (hasL2RemainingProducts(id)) return { success: false, error: { message: '需先將所有商品配回至總倉' } };
    if (L2_HAS_ORDERS.has(id)) return { success: false, error: { message: '此通路分組尚有未完結訂單，無法刪除' } };
    l3Store = l3Store.map((c) => (c.l2_hub_id === id
      ? { ...c, l2_hub_id: null, acceptance_domestic: undefined, acceptance_foreign: undefined }
      : c));
    l2Store = l2Store.filter((h) => h.id !== id);
    persistMockStores();
    return { success: true };
  },
};

// ─── 篩選邏輯 ───────────────────────────────────────────────────────────────
function getBoundL3ByL2(l2Id, channels) {
  return channels.filter((c) => c.l2_hub_id === l2Id);
}
function getActiveL3ByL2(l2Id, channels) {
  return channels.filter((c) => c.status === 'active' && c.l2_hub_id === l2Id);
}
function shouldShowL3SalesChannelFilter(filter, channels, l2Hubs = []) {
  if (filter.viewMode !== 'channel' || !filter.l2Id) return false;
  const hub = l2Hubs.find((item) => item.id === filter.l2Id);
  if (hub != null && hub.l3_channel_count === 0) return false;
  return getBoundL3ByL2(filter.l2Id, channels).length > 0;
}
function buildL2GroupOptions(hubs) {
  return hubs.filter((h) => h.status === 'active').map((h) => ({ value: h.id, label: h.name }));
}
function getAllocationSourceL2Id(filter) {
  if (filter.viewMode !== 'channel' || !filter.l2Id) return null;
  return filter.l2Id;
}
function getAllocationSourceL3Id(filter) {
  if (filter.viewMode !== 'channel' || !filter.l3Id) return null;
  return filter.l3Id;
}
function canAllocateToMain(filter) {
  return filter.viewMode === 'channel' && Boolean(filter.l2Id);
}
function isAllocationDestinationValid(filter, target) {
  const sourceL2Id = getAllocationSourceL2Id(filter);
  const sourceL3Id = getAllocationSourceL3Id(filter);
  if (target.toMain) return canAllocateToMain(filter);
  if (!target.l2Id) return false;
  if (sourceL3Id && target.l3Id === sourceL3Id) return false;
  if (sourceL2Id && !sourceL3Id && target.l2Id === sourceL2Id && !target.l3Id) return false;
  return true;
}
function isSalesChannelRequired(filter, target) {
  if (target.toMain) return false;
  const sourceL2Id = getAllocationSourceL2Id(filter);
  const sourceL3Id = getAllocationSourceL3Id(filter);
  return Boolean(sourceL2Id && !sourceL3Id && target.l2Id === sourceL2Id);
}
function buildAllocatableL2Options(hubs) {
  return buildL2GroupOptions(hubs);
}
function buildL3ChannelOptions(channels, excludeL3Id = null) {
  return channels
    .filter((channel) => channel.id !== excludeL3Id)
    .map((channel) => ({ value: channel.id, label: channel.name }));
}

function filterWarehouseTableData(data, filter) {
  if (filter.viewMode === 'main') return data.filter((row) => row.viewScope !== 'channel');
  if (!filter.l2Id) return [];

  const inL2 = data.filter((row) => row.viewScope === 'channel' && row.l2Id === filter.l2Id);
  if (filter.l3Id) return inL2.filter((row) => row.l3Id === filter.l3Id);

  const parents = inL2.filter((row) => !row.l3Id);
  const details = inL2.filter((row) => row.l3Id);
  return parents.map((parent) => ({
    ...parent,
    l3Breakdown: details.filter(
      (row) => row.sku === parent.sku && row.expiryBatch === parent.expiryBatch,
    ),
  }));
}

function getSourceChannelLabel(filter, l2Hubs, l3Channels) {
  if (filter.viewMode === 'main') return '總倉';
  const l2 = l2Hubs.find((hub) => hub.id === filter.l2Id);
  if (filter.l3Id) {
    const l3 = l3Channels.find((channel) => channel.id === filter.l3Id);
    return l3?.name ?? l2?.name ?? '通路';
  }
  return l2?.name ?? '通路';
}

function BulkAllocationHeaderTip({ title, tip }) {
  return (
    <span className="bulk-allocation-modal__header-with-tip">
      {title}
      <Tooltip title={tip}><InfoCircleOutlined className="bulk-allocation-modal__header-tip" /></Tooltip>
    </span>
  );
}

function getTargetLocationLabel(toMain, targetL2Id, targetL3Id, l2Hubs, l3Channels) {
  if (toMain) return '總倉';
  if (!targetL2Id) return null;
  if (targetL3Id) {
    const l3 = l3Channels.find((channel) => channel.id === targetL3Id);
    if (l3) return l3.name;
  }
  return l2Hubs.find((hub) => hub.id === targetL2Id)?.name ?? null;
}

function BulkAllocationModal({ open, selectedRows, filter, l2Hubs, l3Channels, onClose, onConfirm }) {
  const [toMain, setToMain] = useState(false);
  const [targetL2Id, setTargetL2Id] = useState(null);
  const [targetL3Id, setTargetL3Id] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [remarks, setRemarks] = useState({});

  const sourceChannelLabel = useMemo(
    () => getSourceChannelLabel(filter, l2Hubs, l3Channels),
    [filter, l2Hubs, l3Channels],
  );
  const sourceL2Id = useMemo(() => getAllocationSourceL2Id(filter), [filter]);
  const sourceL3Id = useMemo(() => getAllocationSourceL3Id(filter), [filter]);
  const allowMain = canAllocateToMain(filter);
  const l2TargetOptions = useMemo(() => buildAllocatableL2Options(l2Hubs), [l2Hubs]);
  const destination = useMemo(
    () => ({ toMain, l2Id: targetL2Id, l3Id: targetL3Id }),
    [toMain, targetL2Id, targetL3Id],
  );
  const targetFilter = useMemo(
    () => ({ viewMode: 'channel', l2Id: targetL2Id, l3Id: targetL3Id }),
    [targetL2Id, targetL3Id],
  );
  const showTargetL3Dropdown = toMain || shouldShowL3SalesChannelFilter(targetFilter, l3Channels, l2Hubs);
  const l3Required = isSalesChannelRequired(filter, destination);
  const l3TargetOptions = useMemo(() => {
    if (!targetL2Id || toMain) return [];
    return buildL3ChannelOptions(getActiveL3ByL2(targetL2Id, l3Channels), sourceL3Id);
  }, [targetL2Id, toMain, l3Channels, sourceL3Id]);
  const targetLocationLabel = useMemo(
    () => getTargetLocationLabel(toMain, targetL2Id, targetL3Id, l2Hubs, l3Channels),
    [toMain, targetL2Id, targetL3Id, l2Hubs, l3Channels],
  );

  useEffect(() => {
    if (!open) return;
    setToMain(false);
    setTargetL2Id(sourceL2Id);
    setTargetL3Id(null);
    setQuantities({});
    setRemarks({});
  }, [open, sourceL2Id]);

  useEffect(() => {
    if (toMain || !targetL2Id) {
      if (targetL3Id !== null) setTargetL3Id(null);
      return;
    }
    if (!showTargetL3Dropdown && targetL3Id !== null) {
      setTargetL3Id(null);
      return;
    }
    if (targetL3Id && !l3TargetOptions.some((option) => option.value === targetL3Id)) {
      setTargetL3Id(null);
    }
  }, [toMain, targetL2Id, targetL3Id, showTargetL3Dropdown, l3TargetOptions]);

  const handleToMainChange = (checked) => {
    if (!allowMain) return;
    setToMain(checked);
    if (checked) {
      setTargetL2Id(null);
      setTargetL3Id(null);
    }
  };

  const handleTargetL2Change = (l2Id) => {
    setToMain(false);
    setTargetL2Id(l2Id ?? null);
    setTargetL3Id(null);
  };

  const handleQtyChange = (rowKey, value) => {
    setQuantities((prev) => ({ ...prev, [rowKey]: value }));
  };

  const hasValidTarget = isAllocationDestinationValid(filter, destination);
  const canEnterQty = toMain || Boolean(targetL2Id);

  const canConfirm = useMemo(() => {
    if (!hasValidTarget || selectedRows.length === 0) return false;
    return selectedRows.every((row) => {
      const qty = quantities[row.key];
      return qty != null && qty > 0 && qty <= row.allocatableQty;
    });
  }, [hasValidTarget, selectedRows, quantities]);

  const columns = [
    { title: 'SKU', dataIndex: 'sku', width: 140 },
    { title: '商品名稱', dataIndex: 'productName', width: 220, ellipsis: true },
    { title: '效期_批號', dataIndex: 'expiryBatch', width: 140 },
    { title: '來源通路', width: 120, render: () => sourceChannelLabel },
    { title: '當前可配數', dataIndex: 'allocatableQty', width: 100, align: 'center' },
    {
      title: '配貨位置', width: 140,
      render: () => targetLocationLabel || <span className="bulk-allocation-modal__placeholder">請選擇配貨位置</span>,
    },
    {
      title: '配貨數量', width: 110,
      render: (_, row) => (
        <InputNumber className="bulk-allocation-modal__qty-input" min={1} max={row.allocatableQty || undefined}
          precision={0} value={quantities[row.key] ?? null} disabled={!canEnterQty || row.allocatableQty <= 0}
          onChange={(value) => handleQtyChange(row.key, value)} />
      ),
    },
    {
      title: <BulkAllocationHeaderTip title="配貨前可分配數" tip="配貨至目標位置前，該商品於目標位置的可分配數量" />,
      width: 140, align: 'center', render: () => 0,
    },
    {
      title: <BulkAllocationHeaderTip title="配貨後可分配數" tip="配貨完成後，該商品於目標位置的可分配數量" />,
      width: 140, align: 'center', render: (_, row) => quantities[row.key] ?? 0,
    },
    {
      title: '備註', width: 140,
      render: (_, row) => (
        <Input value={remarks[row.key] ?? ''} allowClear placeholder="選填"
          onChange={(e) => setRemarks((prev) => ({ ...prev, [row.key]: e.target.value }))} />
      ),
    },
  ];

  return (
    <Modal title="批量配貨" open={open} onCancel={onClose} width={1200} destroyOnClose
      footer={<Space><Button onClick={onClose}>取消</Button><Button type="primary" disabled={!canConfirm} onClick={() => { onConfirm?.(); onClose(); }}>確認</Button></Space>}>
      <div className="bulk-allocation-modal__location">
        <span className="bulk-allocation-modal__location-label">配貨位置</span>
        <div className="bulk-allocation-modal__location-fields">
          <Checkbox className="bulk-allocation-modal__main-check" checked={toMain} disabled={!allowMain}
            onChange={(event) => handleToMainChange(event.target.checked)}>總倉</Checkbox>
          <div className="bulk-allocation-modal__location-field">
            <span className={`bulk-allocation-modal__field-label${toMain ? '' : ' bulk-allocation-modal__field-label--required'}`}>通路分組</span>
            <Select className="bulk-allocation-modal__location-select" value={toMain ? undefined : (targetL2Id ?? undefined)}
              options={l2TargetOptions} onChange={handleTargetL2Change} placeholder="請選擇通路分組" disabled={toMain} allowClear />
          </div>
          {showTargetL3Dropdown && (
            <div className="bulk-allocation-modal__location-field">
              <span className={`bulk-allocation-modal__field-label${l3Required ? ' bulk-allocation-modal__field-label--required' : ''}`}>
                銷售通路{!l3Required && <span className="bulk-allocation-modal__field-optional">（非必填）</span>}
              </span>
              <Select className="bulk-allocation-modal__location-select" value={toMain ? undefined : (targetL3Id ?? undefined)}
                options={l3TargetOptions} onChange={(value) => setTargetL3Id(value ?? null)} placeholder="請選擇銷售通路" disabled={toMain} allowClear />
            </div>
          )}
        </div>
      </div>
      <div className="bulk-allocation-modal__section-title">當前選擇資料</div>
      <Table rowKey="key" columns={columns} dataSource={selectedRows} pagination={false} size="small" scroll={{ x: 1390 }} />
    </Modal>
  );
}

function createAllocationLine(sourceL2Id = null) {
  return {
    id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    toMain: false,
    l2Id: sourceL2Id,
    l3Id: null,
    qty: null,
    remark: '',
  };
}

function AllocationLocationCell({ line, l2Hubs, l3Channels, sourceL3Id, l3Required, onL2Change, onL3Change }) {
  const rowFilter = useMemo(
    () => ({ viewMode: 'channel', l2Id: line.l2Id, l3Id: line.l3Id }),
    [line.l2Id, line.l3Id],
  );
  const showL3 = line.toMain || shouldShowL3SalesChannelFilter(rowFilter, l3Channels, l2Hubs);
  const l2Options = useMemo(() => buildAllocatableL2Options(l2Hubs), [l2Hubs]);
  const l3Options = useMemo(() => {
    if (!line.l2Id || line.toMain) return [];
    return buildL3ChannelOptions(getActiveL3ByL2(line.l2Id, l3Channels), sourceL3Id);
  }, [line.l2Id, line.toMain, l3Channels, sourceL3Id]);

  return (
    <div className="allocation-modal__location-cell">
      <div className="allocation-modal__location-field">
        <span className={`allocation-modal__field-label${line.toMain ? '' : ' allocation-modal__field-label--required'}`}>通路分組</span>
        <Select value={line.toMain ? undefined : (line.l2Id ?? undefined)} options={l2Options} onChange={onL2Change}
          placeholder="請選擇通路分組" disabled={line.toMain} allowClear />
      </div>
      {showL3 && (
        <div className="allocation-modal__location-field">
          <span className={`allocation-modal__field-label${l3Required ? ' allocation-modal__field-label--required' : ''}`}>
            銷售通路{!l3Required && <span className="allocation-modal__field-optional">（非必填）</span>}
          </span>
          <Select value={line.toMain ? undefined : (line.l3Id ?? undefined)} options={l3Options} onChange={onL3Change}
            placeholder="請選擇銷售通路" disabled={line.toMain} allowClear />
        </div>
      )}
    </div>
  );
}

function AllocationModal({ open, product, filter, l2Hubs, l3Channels, onClose, onConfirm }) {
  const [lines, setLines] = useState([createAllocationLine()]);
  const sourceChannelLabel = useMemo(
    () => getSourceChannelLabel(filter, l2Hubs, l3Channels),
    [filter, l2Hubs, l3Channels],
  );
  const sourceL2Id = useMemo(() => getAllocationSourceL2Id(filter), [filter]);
  const sourceL3Id = useMemo(() => getAllocationSourceL3Id(filter), [filter]);
  const allowMain = canAllocateToMain(filter);

  useEffect(() => {
    if (!open) return;
    setLines([createAllocationLine(sourceL2Id)]);
  }, [open, product?.key, sourceL2Id]);

  const updateLine = (lineId, patch) => {
    setLines((prev) => prev.map((line) => (line.id === lineId ? { ...line, ...patch } : line)));
  };

  const maxQty = product?.allocatableQty ?? 0;

  const canConfirm = useMemo(() => {
    if (!product || maxQty <= 0) return false;
    const validLines = lines.filter((line) => {
      if (line.qty == null || line.qty <= 0 || line.qty > maxQty) return false;
      return isAllocationDestinationValid(filter, line);
    });
    if (validLines.length === 0) return false;
    return validLines.reduce((sum, line) => sum + line.qty, 0) <= maxQty;
  }, [product, maxQty, lines, filter]);

  const columns = [
    {
      title: '', width: 88,
      render: (_, line) => (
        <Checkbox className="allocation-modal__main-check" checked={line.toMain} disabled={!allowMain}
          onChange={(event) => updateLine(line.id, event.target.checked && allowMain
            ? { toMain: true, l2Id: null, l3Id: null }
            : { toMain: false })}>總倉</Checkbox>
      ),
    },
    {
      title: '配貨位置', width: 220,
      render: (_, line) => (
        <AllocationLocationCell line={line} l2Hubs={l2Hubs} l3Channels={l3Channels} sourceL3Id={sourceL3Id}
          l3Required={isSalesChannelRequired(filter, line)}
          onL2Change={(l2Id) => updateLine(line.id, { toMain: false, l2Id: l2Id ?? null, l3Id: null })}
          onL3Change={(l3Id) => updateLine(line.id, { l3Id: l3Id ?? null })} />
      ),
    },
    {
      title: '配貨數量', width: 120,
      render: (_, line) => (
        <InputNumber className="allocation-modal__qty-input" min={1} max={maxQty || undefined} precision={0}
          value={line.qty ?? null} disabled={(!line.toMain && !line.l2Id) || maxQty <= 0}
          onChange={(value) => updateLine(line.id, { qty: value })} />
      ),
    },
    {
      title: <BulkAllocationHeaderTip title="配貨前可分配數" tip="配貨至目標位置前，該商品於目標位置的可分配數量" />,
      width: 130, align: 'center', render: () => 0,
    },
    {
      title: <BulkAllocationHeaderTip title="配貨後可分配數" tip="配貨完成後，該商品於目標位置的可分配數量" />,
      width: 130, align: 'center', render: (_, line) => line.qty ?? 0,
    },
    {
      title: '備註', width: 140,
      render: (_, line) => (
        <Input value={line.remark} allowClear placeholder="選填"
          onChange={(e) => updateLine(line.id, { remark: e.target.value })} />
      ),
    },
    {
      title: '', width: 48, align: 'center',
      render: (_, line, index) => index === lines.length - 1 ? (
        <Button type="text" icon={<PlusOutlined />} className="allocation-modal__add-row"
          onClick={() => setLines((prev) => [...prev, createAllocationLine(sourceL2Id)])} />
      ) : null,
    },
  ];

  return (
    <Modal title="配貨" open={open} onCancel={onClose} width={1080} destroyOnClose
      footer={<Space><Button onClick={onClose}>取消</Button>
        <Button type="primary" disabled={!canConfirm} onClick={() => { onConfirm?.(); onClose(); }}>確認</Button></Space>}>
      {product && (
        <>
          <div className="allocation-modal__summary">
            <div className="allocation-modal__summary-item"><span className="allocation-modal__summary-label">SKU</span><span className="allocation-modal__summary-value">{product.sku}</span></div>
            <div className="allocation-modal__summary-item"><span className="allocation-modal__summary-label">商品名稱</span><span className="allocation-modal__summary-value">{product.productName}</span></div>
            <div className="allocation-modal__summary-item"><span className="allocation-modal__summary-label">效期_批號</span><span className="allocation-modal__summary-value">{product.expiryBatch}</span></div>
            <div className="allocation-modal__summary-item"><span className="allocation-modal__summary-label">來源通路</span><span className="allocation-modal__summary-value">{sourceChannelLabel}</span></div>
            <div className="allocation-modal__summary-item"><span className="allocation-modal__summary-label">當前可分配數</span><span className="allocation-modal__summary-value">{product.allocatableQty}</span></div>
          </div>
          <div className="allocation-modal__section-title">當前選擇資料</div>
          <Table rowKey="id" columns={columns} dataSource={lines} pagination={false} size="small" />
        </>
      )}
    </Modal>
  );
}

function useL2L3CascadeFilter(l2Hubs, l3Channels) {
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const l2Options = useMemo(() => buildL2GroupOptions(l2Hubs), [l2Hubs]);
  const activeL3ForL2 = useMemo(() => {
    if (filter.viewMode !== 'channel' || !filter.l2Id) return [];
    return getActiveL3ByL2(filter.l2Id, l3Channels);
  }, [filter.viewMode, filter.l2Id, l3Channels]);
  const l3Options = useMemo(() => buildL3ChannelOptions(activeL3ForL2), [activeL3ForL2]);

  useEffect(() => {
    if (filter.viewMode !== 'channel' || !filter.l2Id) return;
    const hub = l2Hubs.find((item) => item.id === filter.l2Id);
    const boundL3 = getBoundL3ByL2(filter.l2Id, l3Channels);
    const activeL3 = getActiveL3ByL2(filter.l2Id, l3Channels);
    const hasNoSalesChannel =
      (hub != null && hub.l3_channel_count === 0) ||
      boundL3.length === 0 ||
      activeL3.length === 0;
    if (hasNoSalesChannel) {
      if (filter.l3Id !== null) setFilter((prev) => ({ ...prev, l3Id: null }));
      return;
    }
    if (filter.l3Id && !activeL3.some((channel) => channel.id === filter.l3Id)) {
      setFilter((prev) => ({ ...prev, l3Id: null }));
    }
  }, [filter.viewMode, filter.l2Id, filter.l3Id, l3Channels, l2Hubs]);

  const handleViewModeChange = useCallback((viewMode) => {
    if (viewMode === 'main') {
      setFilter({ viewMode: 'main', l2Id: null, l3Id: null });
      return;
    }
    setFilter({ viewMode: 'channel', l2Id: null, l3Id: null });
  }, []);

  const handleL2Change = useCallback((l2Id) => {
    if (!l2Id) {
      setFilter((prev) => ({ ...prev, viewMode: 'channel', l2Id: null, l3Id: null }));
      return;
    }
    setFilter((prev) => ({
      ...prev,
      viewMode: 'channel',
      l2Id,
      l3Id: null,
    }));
  }, []);

  const handleL3Change = useCallback((l3Id) => {
    setFilter((prev) => ({ ...prev, viewMode: 'channel', l3Id }));
  }, []);

  const resetFilter = useCallback(() => {
    setFilter({ ...DEFAULT_FILTER });
  }, []);

  return { filter, l2Options, l3Options, handleViewModeChange, handleL2Change, handleL3Change, resetFilter };
}

function useL2HubManagement() {
  const [l2Hubs, setL2Hubs] = useState([]);
  const [l3Channels, setL3Channels] = useState([]);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [hubs, ch] = await Promise.all([api.fetchL2Hubs(), api.fetchL3Channels()]);
      setL2Hubs(hubs);
      setL3Channels(ch);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const detectConflicts = useCallback((ids, editingId) => {
    return ids.reduce((acc, l3Id) => {
      const ch = l3Channels.find((c) => c.id === l3Id);
      if (!ch?.l2_hub_id || ch.l2_hub_id === editingId) return acc;
      const from = l2Hubs.find((h) => h.id === ch.l2_hub_id);
      if (from) acc.push({ l3Name: ch.name, fromL2Name: from.name });
      return acc;
    }, []);
  }, [l3Channels, l2Hubs]);
  const saveL2Hub = useCallback(async (values, editingId) => {
    const payload = {
      name: values.name.trim(),
      l3_channel_ids: values.l3_channel_ids ?? [],
      acceptance_domestic: normalizeAcceptanceSettings(values.acceptance_domestic),
      acceptance_foreign: normalizeAcceptanceSettings(values.acceptance_foreign),
      l3_acceptance_rules: normalizeL3AcceptanceRules(
        values.enable_l3_acceptance,
        values.l3_acceptance_rules,
        values.l3_channel_ids ?? [],
      ),
      status: 'active',
    };
    const res = editingId ? await api.updateL2Hub({ id: editingId, ...payload }) : await api.createL2Hub(payload);
    if (!res.success) { message.error(res.error.message); return false; }
    message.success(editingId ? '通路分組已更新' : '通路分組已建立');
    await refresh();
    return true;
  }, [refresh]);
  const deleteL2Hub = useCallback(async (id) => {
    const res = await api.deleteL2Hub(id);
    if (!res.success) { message.error(res.error.message); return false; }
    message.success('通路分組已刪除');
    await refresh();
    return true;
  }, [refresh]);
  return { l2Hubs, l3Channels, loading, saveL2Hub, deleteL2Hub, detectConflicts };
}

// ─── 組件 ───────────────────────────────────────────────────────────────────
function HierarchyFilterPanel({ filter, l2Hubs, l2Options, l3Options, l3Channels, onViewModeChange, onL2Change, onL3Change }) {
  const isChannelMode = filter.viewMode === 'channel';
  const showL3Dropdown = shouldShowL3SalesChannelFilter(filter, l3Channels, l2Hubs);
  return (
    <div className="filter-field col-12 hierarchy-filter-panel hierarchy-filter-panel--embedded">
      <span className="filter-label">虛擬倉</span>
      <div className="hierarchy-filter-panel__controls">
        <Radio.Group className="hierarchy-filter-panel__mode" value={filter.viewMode} onChange={(e) => onViewModeChange(e.target.value)}>
          <Radio value="main">總倉</Radio>
          <Radio value="channel">通路</Radio>
        </Radio.Group>
        {isChannelMode && (
          <div className="hierarchy-filter-panel__channel-fields">
            <div className="hierarchy-filter-panel__field">
              <span className="hierarchy-filter-panel__label">通路分組</span>
              <Select className="hierarchy-filter-panel__select" value={filter.l2Id ?? undefined} options={l2Options} onChange={onL2Change} placeholder="請選擇通路分組" allowClear />
            </div>
            {showL3Dropdown && (
              <div className="hierarchy-filter-panel__field">
                <span className="hierarchy-filter-panel__label">銷售通路</span>
                <Select className="hierarchy-filter-panel__select" value={filter.l3Id ?? undefined} options={l3Options} onChange={onL3Change} placeholder="請選擇銷售通路" />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function parseRatio(value) {
  if (!value) return { numerator: null, denominator: null };
  const match = String(value).trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return { numerator: null, denominator: null };
  return { numerator: Number(match[1]), denominator: Number(match[2]) };
}

function formatRatio(numerator, denominator) {
  if (numerator == null || denominator == null) return '';
  return `${numerator}/${denominator}`;
}

function parseFlatDays(value) {
  if (!value) return null;
  const match = String(value).trim().match(/^<\s*(\d+)\s*天?$/);
  if (!match) return null;
  return Number(match[1]);
}

function formatFlatDays(days) {
  if (days == null) return '';
  return `<${days}天`;
}

function RatioInput({ value, onChange }) {
  const parsed = parseRatio(value);
  const [numerator, setNumerator] = useState(parsed.numerator);
  const [denominator, setDenominator] = useState(parsed.denominator);

  useEffect(() => {
    const next = parseRatio(value);
    setNumerator(next.numerator);
    setDenominator(next.denominator);
  }, [value]);

  const emit = (nextNumerator, nextDenominator) => {
    onChange?.(formatRatio(nextNumerator, nextDenominator));
  };

  return (
    <div className="acceptance-ratio-input">
      <InputNumber className="acceptance-ratio-input__box" min={1} precision={0} controls={false}
        value={numerator}
        onChange={(next) => {
          const num = typeof next === 'number' ? next : null;
          setNumerator(num);
          emit(num, denominator);
        }} />
      <span className="acceptance-ratio-input__slash" aria-hidden>/</span>
      <InputNumber className="acceptance-ratio-input__box" min={1} precision={0} controls={false}
        value={denominator}
        onChange={(next) => {
          const den = typeof next === 'number' ? next : null;
          setDenominator(den);
          emit(numerator, den);
        }} />
    </div>
  );
}

function FlatDaysInput({ value, onChange }) {
  const [days, setDays] = useState(() => parseFlatDays(value));

  useEffect(() => {
    setDays(parseFlatDays(value));
  }, [value]);

  return (
    <div className="acceptance-flat-days-input">
      <span className="acceptance-flat-days-input__prefix" aria-hidden>&lt;</span>
      <InputNumber className="acceptance-ratio-input__box" min={1} precision={0} controls={false}
        value={days}
        onChange={(next) => {
          const num = typeof next === 'number' ? next : null;
          setDays(num);
          onChange?.(formatFlatDays(num));
        }} />
      <span className="acceptance-flat-days-input__suffix">天</span>
    </div>
  );
}

function AcceptanceRuleFields({ title, prefix, namePath, watchPath }) {
  const path = namePath ?? [prefix];
  const valuePath = watchPath ?? path;
  const form = Form.useFormInstance();
  const useTierRatio = Form.useWatch([...valuePath, 'use_tier_ratio'], form);
  const tiers = [
    { name: 'tier_0_30', label: '0-30天' },
    { name: 'tier_31_90', label: '31-90天' },
    { name: 'tier_91_365', label: '91-365天' },
    { name: 'tier_366_plus', label: '366天以上' },
  ];
  return (
    <div className="acceptance-rule-fields">
      <div className="acceptance-rule-fields__heading">{title}</div>
      <div className="acceptance-rule-fields__toggle-row">
        <span className="acceptance-rule-fields__toggle-label">是否啟用總效期分級比例</span>
        <Form.Item name={[...path, 'use_tier_ratio']} noStyle>
          <Radio.Group>
            <Radio value={true}>是</Radio>
            <Radio value={false}>否</Radio>
          </Radio.Group>
        </Form.Item>
      </div>
      {useTierRatio ? (
        <div className="acceptance-rule-fields__tier-group">
          {tiers.map(({ name, label }) => (
            <Form.Item key={name} name={[...path, name]} label={label} className="acceptance-rule-fields__item">
              <RatioInput />
            </Form.Item>
          ))}
        </div>
      ) : (
        <Form.Item name={[...path, 'flat_value']} className="acceptance-rule-fields__item">
          <FlatDaysInput />
        </Form.Item>
      )}
    </div>
  );
}

function toL3RowArray(rows) {
  if (Array.isArray(rows)) return rows;
  if (rows && typeof rows === 'object') {
    return Object.keys(rows).sort((a, b) => Number(a) - Number(b)).map((key) => rows[key]).filter(Boolean);
  }
  return [];
}

function L3AcceptanceRuleList({ l3Channels }) {
  const form = Form.useFormInstance();
  const enabled = Form.useWatch('enable_l3_acceptance', form) === true;
  const selectedIds = Form.useWatch('l3_channel_ids', form) ?? [];
  const watchedRows = Form.useWatch('l3_acceptance_rules', form);
  const idToName = new Map(l3Channels.map((channel) => [channel.id, channel.name]));

  const handleEnableChange = (value) => {
    if (!value) return;
    if (toL3RowArray(form.getFieldValue('l3_acceptance_rules')).length === 0) {
      form.setFieldsValue({ l3_acceptance_rules: [createEmptyL3AcceptanceFormRow()] });
    }
  };

  const handleRemoveRow = (fieldName, totalCount, remove) => {
    if (totalCount > 1) {
      remove(fieldName);
      return;
    }
    Modal.confirm({
      title: '若刪除此設定，銷售通路將無任何允收限制設定',
      okText: '確定',
      cancelText: '取消',
      onOk: () => {
        remove(fieldName);
        form.setFieldsValue({ enable_l3_acceptance: false });
      },
    });
  };

  return (
    <div className="l3-acceptance-rule-list">
      <div className="l2-hub-form-drawer__section-title">是否設定銷售通路允收限制</div>
      <Form.Item name="enable_l3_acceptance" className="l3-acceptance-rule-list__toggle">
        <Radio.Group onChange={(event) => handleEnableChange(event.target.value === true)}>
          <Radio value={true}>是</Radio>
          <Radio value={false}>否</Radio>
        </Radio.Group>
      </Form.Item>
      <Form.List name="l3_acceptance_rules">
        {(fields, { add, remove }) => (
          enabled ? fields.map((field, index) => {
            const currentId = toL3RowArray(watchedRows)[index]?.l3_channel_id;
            const isOrphan = Boolean(currentId && !selectedIds.includes(currentId));
            const takenIds = new Set(toL3RowArray(watchedRows).map((item, itemIndex) => (itemIndex === index ? undefined : item.l3_channel_id)).filter(Boolean));
            const optionMap = new Map();
            if (currentId && !selectedIds.includes(currentId)) {
              optionMap.set(currentId, { value: currentId, label: idToName.get(currentId) ?? currentId, disabled: true });
            }
            selectedIds.forEach((id) => {
              optionMap.set(id, { value: id, label: idToName.get(id) ?? id, disabled: takenIds.has(id) });
            });
            return (
              <div className="l3-acceptance-rule-row" key={field.key}>
                <div className="l3-acceptance-rule-row__header">
                  <Form.Item name={[field.name, 'l3_channel_id']} className="l3-acceptance-rule-row__channel">
                    <Select allowClear placeholder="選擇銷售通路" options={[...optionMap.values()]} disabled={isOrphan} optionFilterProp="label" showSearch />
                  </Form.Item>
                  <div className="l3-acceptance-rule-row__actions">
                    <Button type="text" htmlType="button" icon={<PlusOutlined />} onClick={() => add(createEmptyL3AcceptanceFormRow())} aria-label="新增銷售通路允收" />
                    <Button type="text" htmlType="button" icon={<MinusOutlined />} onClick={() => handleRemoveRow(field.name, fields.length, remove)} aria-label="刪除此列允收" />
                  </div>
                </div>
                <AcceptanceRuleFields title="國內商品" namePath={[field.name, 'acceptance_domestic']} watchPath={['l3_acceptance_rules', field.name, 'acceptance_domestic']} />
                <AcceptanceRuleFields title="國外商品" namePath={[field.name, 'acceptance_foreign']} watchPath={['l3_acceptance_rules', field.name, 'acceptance_foreign']} />
              </div>
            );
          }) : null
        )}
      </Form.List>
    </div>
  );
}

function isChannelTakenByOtherHub(channel, editingHubId) {
  return channel.l2_hub_id != null && channel.l2_hub_id !== editingHubId;
}

function findPartnerTypeKeyByChannelName(channelName) {
  return PARTNER_CHANNEL_CATALOG.find((type) => type.channels.includes(channelName))?.key;
}

function SalesChannelPicker({ value = [], onChange, l3Channels, editingHubId }) {
  const form = Form.useFormInstance();
  const [partnerTypeKey, setPartnerTypeKey] = useState(undefined);

  const availableChannels = useMemo(
    () => l3Channels.filter((channel) => channel.status === 'active' || channel.l2_hub_id === editingHubId),
    [l3Channels, editingHubId],
  );

  const idToChannel = useMemo(() => {
    const map = new Map();
    availableChannels.forEach((channel) => map.set(channel.id, channel));
    return map;
  }, [availableChannels]);

  const nameToChannel = useMemo(() => {
    const map = new Map();
    availableChannels.forEach((channel) => map.set(channel.name, channel));
    return map;
  }, [availableChannels]);

  const selectedIdsKey = value.join(',');
  useEffect(() => {
    if (!editingHubId || value.length === 0) return;
    if (partnerTypeKey) return;
    const first = idToChannel.get(value[0]);
    if (!first) return;
    const typeKey = findPartnerTypeKeyByChannelName(first.name);
    if (typeKey) setPartnerTypeKey(typeKey);
  }, [editingHubId, selectedIdsKey, idToChannel, value, partnerTypeKey]);

  const currentType = partnerTypeKey ? getPartnerTypeByKey(partnerTypeKey) : undefined;
  const currentTypeChannelIds = useMemo(() => {
    if (!currentType) return [];
    return currentType.channels.map((name) => nameToChannel.get(name)?.id).filter(Boolean);
  }, [currentType, nameToChannel]);
  const currentTypeChannelIdSet = useMemo(() => new Set(currentTypeChannelIds), [currentTypeChannelIds]);

  const currentTypeSelectedIds = useMemo(
    () => value.filter((id) => currentTypeChannelIdSet.has(id)),
    [value, currentTypeChannelIdSet],
  );

  const nameOptions = useMemo(() => {
    if (!currentType) return [];
    return currentType.channels
      .map((name) => nameToChannel.get(name))
      .filter(Boolean)
      .map((channel) => {
        const takenByOther = isChannelTakenByOtherHub(channel, editingHubId);
        return {
          value: channel.id,
          label: takenByOther
            ? `${channel.name}（已歸屬其他通路分組）`
            : channel.name,
          disabled: takenByOther,
        };
      });
  }, [currentType, nameToChannel, editingHubId]);

  const selectedChannels = useMemo(
    () => value.map((id) => idToChannel.get(id)).filter(Boolean),
    [value, idToChannel],
  );

  const syncAcceptanceRulesAfterRemove = (removedIds) => {
    if (removedIds.length === 0) return;
    const removedSet = new Set(removedIds);
    const currentRules = toL3RowArray(form.getFieldValue('l3_acceptance_rules'));
    const removedAnyConfigured = currentRules.some((row) => row.l3_channel_id && removedSet.has(row.l3_channel_id));
    if (!removedAnyConfigured) return;

    const nextRules = currentRules.filter((row) => !row.l3_channel_id || !removedSet.has(row.l3_channel_id));
    const hasConfiguredRule = nextRules.some((row) => Boolean(row.l3_channel_id));
    if (!hasConfiguredRule) {
      form.setFieldsValue({
        enable_l3_acceptance: false,
        l3_acceptance_rules: [createEmptyL3AcceptanceFormRow()],
      });
      return;
    }
    form.setFieldsValue({ l3_acceptance_rules: nextRules });
  };

  const applyChange = (nextIds, isBatch = false) => {
    const removedIds = value.filter((id) => !nextIds.includes(id));
    const blockedChannels = [];
    for (const id of removedIds) {
      const channel = idToChannel.get(id);
      if (!editingHubId || channel?.l2_hub_id !== editingHubId) continue;
      if (getChannelRemovalReason(channel)) blockedChannels.push(channel);
    }
    if (blockedChannels.length > 0) {
      warnChannelRemovalBlocked(blockedChannels, isBatch);
      return;
    }

    onChange?.(nextIds);
    syncAcceptanceRulesAfterRemove(removedIds);
  };

  const handleCurrentTypeChange = (selectedInType) => {
    const keptFromOtherTypes = value.filter((id) => !currentTypeChannelIdSet.has(id));
    applyChange([...keptFromOtherTypes, ...selectedInType]);
  };

  const handleSelectAllForType = () => {
    if (!currentType) return;
    const idsToAdd = currentType.channels
      .map((name) => nameToChannel.get(name))
      .filter(Boolean)
      .filter((channel) => !isChannelTakenByOtherHub(channel, editingHubId))
      .map((channel) => channel.id);
    const keptFromOtherTypes = value.filter((id) => !currentTypeChannelIdSet.has(id));
    applyChange([...new Set([...keptFromOtherTypes, ...idsToAdd])]);
  };

  return (
    <div className="sales-channel-picker">
      <div className="sales-channel-picker__field">
        <div className="sales-channel-picker__label">合作通路類型</div>
        <Select
          className="sales-channel-picker__type-select"
          value={partnerTypeKey}
          options={PARTNER_CHANNEL_CATALOG.map((type) => ({ value: type.key, label: type.label }))}
          placeholder="請選擇合作通路類型"
          onChange={(key) => setPartnerTypeKey(key)}
          allowClear
          onClear={() => setPartnerTypeKey(undefined)}
        />
      </div>
      {currentType && (
        <div className="sales-channel-picker__field sales-channel-picker__field--expand">
          <div className="sales-channel-picker__name-header">
            <div className="sales-channel-picker__label">通路名稱</div>
            <Button type="link" size="small" className="sales-channel-picker__select-all"
              disabled={currentType.channels.length === 0 || nameOptions.length === 0}
              onClick={handleSelectAllForType}>全選</Button>
          </div>
          <Select mode="multiple" className="sales-channel-picker__name-select"
            placeholder={nameOptions.length === 0 ? '此類型尚無通路' : '請選擇通路名稱（一個銷售通路僅能歸屬一個通路分組）'}
            value={currentTypeSelectedIds} options={nameOptions} onChange={handleCurrentTypeChange}
            optionFilterProp="label" disabled={nameOptions.length === 0} showSearch
            autoClearSearchValue={false} maxTagCount={0} maxTagPlaceholder={() => null}
            menuItemSelectedIcon={<CheckOutlined />}
            popupClassName="sales-channel-picker__name-dropdown" />
        </div>
      )}
      <div className="sales-channel-picker__selected">
        <div className="sales-channel-picker__selected-header">
          <div className="sales-channel-picker__label">
            已選擇
            <span className="sales-channel-picker__selected-count">（{value.length}）</span>
          </div>
          <Tooltip title="全部刪除">
            <Button type="text" icon={<DeleteOutlined />} className="sales-channel-picker__clear-all"
              aria-label="全部刪除" disabled={value.length === 0} onClick={() => applyChange([], true)} />
          </Tooltip>
        </div>
        {selectedChannels.length === 0 ? (
          <div className="sales-channel-picker__selected-empty">尚未選擇銷售通路</div>
        ) : (
          <div className="sales-channel-picker__selected-list">
            {selectedChannels.map((channel) => (
              <Tag key={channel.id} className="sales-channel-picker__selected-tag" closable
                closeIcon={<CloseOutlined />}
                onClose={(event) => {
                  event.preventDefault();
                  applyChange(value.filter((id) => id !== channel.id));
                }}>
                {channel.name}
              </Tag>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function L2HubFormDrawer({ open, editingHub, l3Channels, existingNames, onClose, onSubmit, detectConflicts }) {
  const [form] = Form.useForm();
  useEffect(() => {
    if (!open) return;
    if (editingHub) {
      const boundChannels = l3Channels.filter((c) => c.l2_hub_id === editingHub.id);
      const l3Rows = toL3AcceptanceFormRows(boundChannels);
      form.setFieldsValue({
        name: editingHub.name,
        l3_channel_ids: boundChannels.map((c) => c.id),
        acceptance_domestic: toFormAcceptance(editingHub.acceptance_domestic),
        acceptance_foreign: toFormAcceptance(editingHub.acceptance_foreign),
        enable_l3_acceptance: l3Rows.some((row) => Boolean(row.l3_channel_id)),
        l3_acceptance_rules: l3Rows,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        l3_channel_ids: [],
        acceptance_domestic: { ...EMPTY_ACCEPTANCE_FORM },
        acceptance_foreign: { ...EMPTY_ACCEPTANCE_FORM },
        enable_l3_acceptance: false,
        l3_acceptance_rules: [createEmptyL3AcceptanceFormRow()],
      });
    }
  }, [open, editingHub, l3Channels, form]);

  const handleFinish = async (values) => {
    const acceptanceConfirmed = await confirmMissingAcceptance(values);
    if (!acceptanceConfirmed) return;

    const conflicts = detectConflicts(values.l3_channel_ids ?? [], editingHub?.id);
    if (conflicts.length) {
      const ok = await new Promise((resolve) => {
        Modal.confirm({
          title: '銷售通路轉移確認',
          content: (
            <div style={{ whiteSpace: 'pre-line' }}>
              {conflicts.map((c) => `「${c.l3Name}」目前已屬於「${c.fromL2Name}」通路分組，儲存後將自動從「${c.fromL2Name}」移除並轉移至當前通路分組。`).join('\n')}
              {'\n'}是否確認？
            </div>
          ),
          okText: '確認轉移', cancelText: '取消',
          onOk: () => resolve(true), onCancel: () => resolve(false),
        });
      });
      if (!ok) return;
    }
    await onSubmit(values);
  };

  return (
    <Drawer
      title={editingHub ? '編輯通路分組' : '新增通路分組'}
      width={600} open={open} onClose={onClose} destroyOnClose
      footer={<Space style={{ float: 'right' }}><Button onClick={onClose}>取消</Button><Button type="primary" onClick={() => form.submit()}>儲存</Button></Space>}
    >
      <Form form={form} layout="vertical" onFinish={handleFinish} initialValues={{
        enable_l3_acceptance: false,
        l3_acceptance_rules: [createEmptyL3AcceptanceFormRow()],
      }}>
        <Form.Item name="name" label="通路分組名稱" rules={[
          { required: true, whitespace: true, message: '請輸入通路分組名稱' },
          { validator: async (_, v) => { if (v?.trim() && existingNames.some((n) => n === v.trim() && n !== editingHub?.name)) throw new Error('名稱不可與其他通路分組重複'); } },
        ]}>
          <Input placeholder="例如：線上2C" maxLength={50} showCount />
        </Form.Item>
        <div className="l2-hub-form-drawer__section-title">允收天數</div>
        <AcceptanceRuleFields title="國內商品" namePath={['acceptance_domestic']} />
        <AcceptanceRuleFields title="國外商品" namePath={['acceptance_foreign']} />
        <Form.Item name="l3_channel_ids" label="銷售通路" rules={[
          { required: true, type: 'array', min: 1, message: '請至少選擇一個銷售通路' },
        ]}>
          <SalesChannelPicker
            l3Channels={l3Channels}
            editingHubId={editingHub?.id ?? null}
          />
        </Form.Item>
        <L3AcceptanceRuleList l3Channels={l3Channels} />
      </Form>
    </Drawer>
  );
}

function L2HubManagementModal({ open, l2Hubs, l3Channels, loading, onClose, onSave, onDelete, detectConflicts }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingHub, setEditingHub] = useState(null);
  const names = useMemo(() => l2Hubs.map((h) => h.name), [l2Hubs]);

  const columns = [
    { title: '通路分組名稱', dataIndex: 'name', ellipsis: true },
    { title: '銷售通路數', dataIndex: 'l3_channel_count', width: 100, align: 'center' },
    { title: '允收（國內）', key: 'acceptance_domestic', width: 140, ellipsis: true, render: (_, r) => formatAcceptanceSummary(r.acceptance_domestic) },
    { title: '允收（國外）', key: 'acceptance_foreign', width: 140, ellipsis: true, render: (_, r) => formatAcceptanceSummary(r.acceptance_foreign) },
    { title: '操作', key: 'action', width: 120, align: 'center', render: (_, r) => (
      <Space size="small">
        <Button type="link" size="small" icon={<EditOutlined />} onClick={() => { setEditingHub(r); setDrawerOpen(true); }}>編輯</Button>
        <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => {
          if (hasL2RemainingProducts(r.id)) {
            Modal.warning({ title: '需先將所有商品配回至總倉', okText: '確定' });
            return;
          }
          if (L2_HAS_ORDERS.has(r.id)) {
            Modal.warning({ title: '此通路分組尚有未完結訂單，無法刪除', okText: '確定' });
            return;
          }
          void (async () => {
            const ok = await onDelete(r.id);
            if (ok && editingHub?.id === r.id) { setDrawerOpen(false); setEditingHub(null); }
          })();
        }}>刪除</Button>
      </Space>
    )},
  ];

  return (
    <>
      <Modal title="通路分組設定" open={open} onCancel={onClose} footer={null} width={1080} destroyOnClose>
        <div className="l2-hub-management-modal__toolbar">
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingHub(null); setDrawerOpen(true); }}>新增通路分組</Button>
        </div>
        <Table rowKey="id" columns={columns} dataSource={l2Hubs} loading={loading} pagination={false} size="small" scroll={{ y: 400 }} />
        <p className="l2-hub-management-modal__hint">總倉為實體庫存來源，不可在此編輯。一個銷售通路同一時間僅能歸屬一個通路分組。</p>
      </Modal>
      <L2HubFormDrawer open={drawerOpen} editingHub={editingHub} l3Channels={l3Channels} existingNames={names}
        onClose={() => { setDrawerOpen(false); setEditingHub(null); }}
        onSubmit={async (v) => { const ok = await onSave(v, editingHub?.id); if (ok) { setDrawerOpen(false); setEditingHub(null); } }}
        detectConflicts={detectConflicts} />
    </>
  );
}

const MOCK_TABLE = WAREHOUSE_PRODUCT_MOCK;

const menuItems = [
  { key: 'platform', label: '平台', children: [] },
  { key: 'common', label: '共用功能', children: [
    { key: 'common-report', label: '報表' }, { key: 'common-special', label: '特例出貨' },
    { key: 'common-cost', label: '成本目録' }, { key: 'common-currency', label: '通貨管理' },
    { key: 'common-finance-ship', label: '帳務出貨' }, { key: 'common-monthly', label: '月結帳單' },
    { key: 'common-inventory', label: '倉庫總盤點' },
  ]},
  { key: 'distribution', label: '配貨管理', children: [
    { key: 'virtual-warehouse', label: '虛擬倉' }, { key: 'distribution-records', label: '配貨記録' },
  ]},
  { key: 'products', label: '品牌', children: [] },
  { key: 'finance', label: '財務', children: [] },
];

const L3_BREAKDOWN_COLUMNS = [
  { title: '銷售通路', dataIndex: 'l3Name', width: 160 },
  { title: '商品名稱', dataIndex: 'productName', ellipsis: true },
  { title: '效期_批號', dataIndex: 'expiryBatch', width: 150 },
  { title: '當前可配數', dataIndex: 'allocatableQty', width: 120, align: 'center' },
];

const BRAND_OPTIONS = [
  { value: '英國 Crude', label: '英國 Crude' },
  { value: 'FreezedryReunion凍物團圓', label: 'FreezedryReunion凍物團圓' },
  { value: 'Roots Foods', label: 'Roots Foods' },
  { value: 'Agnesi', label: 'Agnesi' },
  { value: '詠恩生技', label: '詠恩生技' },
  { value: '澳洲Ozganics', label: '澳洲Ozganics' },
  { value: '英國Higher Living', label: '英國Higher Living' },
];

function escapeCsvCell(value) {
  const text = value == null ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function downloadCsv(filename, headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((row) => row.map(escapeCsvCell).join(','))];
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function buildCsvTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function exportWarehouseTableCsv({ rows, filter, l2Hubs, l3Channels }) {
  if (!rows?.length) return { success: false, message: '目前沒有可匯出的資料' };

  const l2NameById = new Map(l2Hubs.map((hub) => [hub.id, hub.name]));
  const l3NameById = new Map(l3Channels.map((channel) => [channel.id, channel.name]));
  let headers;
  let csvRows;
  let scope;

  if (filter.viewMode === 'main') {
    scope = '總倉';
    headers = ['SKU', '商品名稱', '效期_批號', '位置', '當前可配數', '實際倉庫數量'];
    csvRows = rows.map((row) => [row.sku, row.productName, row.expiryBatch, '總倉', row.allocatableQty, row.actualQty]);
  } else if (filter.l3Id) {
    scope = '銷售通路';
    headers = ['SKU', '商品名稱', '效期_批號', '銷售通路', '總倉當前可配數', '當前可配數', '實際倉庫數量'];
    csvRows = rows.map((row) => [
      row.sku, row.productName, row.expiryBatch,
      row.l3Name || l3NameById.get(row.l3Id) || filter.l3Id,
      row.mainAllocatableQty ?? '', row.allocatableQty, row.actualQty,
    ]);
  } else if (filter.l2Id) {
    scope = '通路分組';
    headers = ['SKU', '商品名稱', '效期_批號', '通路分組', '總倉當前可配數', '當前可配數', '實際倉庫數量'];
    csvRows = rows.map((row) => [
      row.sku, row.productName, row.expiryBatch,
      l2NameById.get(row.l2Id) || l2NameById.get(filter.l2Id) || filter.l2Id,
      row.mainAllocatableQty ?? '', row.allocatableQty, row.actualQty,
    ]);
  } else {
    return { success: false, message: '請先選擇虛擬倉篩選條件後再匯出' };
  }

  const filename = `虛擬倉匯出_${scope}_${buildCsvTimestamp()}.csv`;
  downloadCsv(filename, headers, csvRows);
  return { success: true, filename, count: csvRows.length };
}

function VirtualWarehousePage() {
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [expandedRowKeys, setExpandedRowKeys] = useState([]);
  const [pageSize, setPageSize] = useState(20);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bulkAllocationOpen, setBulkAllocationOpen] = useState(false);
  const [allocationProduct, setAllocationProduct] = useState(null);
  const [brandFilter, setBrandFilter] = useState(undefined);
  const { l2Hubs, l3Channels, loading, saveL2Hub, deleteL2Hub, detectConflicts } = useL2HubManagement();
  const { filter, l2Options, l3Options, handleViewModeChange, handleL2Change, handleL3Change, resetFilter } = useL2L3CascadeFilter(l2Hubs, l3Channels);
  const tableData = useMemo(() => filterWarehouseTableData(MOCK_TABLE, filter), [filter]);
  const canExpandL3 = filter.viewMode === 'channel' && Boolean(filter.l2Id) && !filter.l3Id;

  useEffect(() => {
    setExpandedRowKeys([]);
    setSelectedRowKeys([]);
  }, [filter.viewMode, filter.l2Id, filter.l3Id]);

  const selectedRows = useMemo(
    () => tableData.filter((row) => selectedRowKeys.includes(row.key)),
    [tableData, selectedRowKeys],
  );

  const expandable = useMemo(() => {
    if (!canExpandL3) return undefined;
    return {
      expandedRowKeys,
      onExpand: (expanded, record) => {
        setExpandedRowKeys(expanded ? [record.key] : []);
      },
      expandIconColumnIndex: 1,
      columnWidth: 36,
      expandIcon: ({ expanded, onExpand, record }) => (
        <CaretDownFilled
          className={`l2-expand-icon${expanded ? ' l2-expand-icon--open' : ''}`}
          onClick={(event) => onExpand(record, event)}
        />
      ),
      expandedRowRender: (record) => {
        const breakdown = record.l3Breakdown ?? [];
        if (breakdown.length === 0) {
          return <div className="l3-breakdown-panel"><div className="l3-breakdown-empty">銷售通路並無分配數量</div></div>;
        }
        return (
          <div className="l3-breakdown-panel">
            <Table className="l3-breakdown-table" rowKey="key" columns={L3_BREAKDOWN_COLUMNS}
              dataSource={breakdown} pagination={false} size="small" />
          </div>
        );
      },
    };
  }, [canExpandL3, expandedRowKeys]);

  const columns = useMemo(() => {
    const qtyColumns = [
      ...(filter.viewMode === 'channel'
        ? [{ title: '總倉當前可配數', dataIndex: 'mainAllocatableQty', width: 130, align: 'center' }]
        : []),
      { title: '當前可分配數', dataIndex: 'allocatableQty', width: 120, align: 'center' },
      {
        title: '實際倉庫數量',
        dataIndex: 'actualQty',
        width: 120,
        align: 'center',
        sorter: (a, b) => a.actualQty - b.actualQty,
      },
    ];
    return [
      { title: 'SKU', dataIndex: 'sku', width: 140 },
      { title: '商品名稱', dataIndex: 'productName', width: 200, ellipsis: true },
      {
        title: '效期_批號',
        dataIndex: 'expiryBatch',
        width: 150,
        sorter: (a, b) => String(a.expiryBatch).localeCompare(String(b.expiryBatch), 'zh-Hant'),
      },
      ...qtyColumns,
      { title: '', key: 'action', width: 64, align: 'center', render: (_, record) => (
        <a className="action-link" onClick={() => setAllocationProduct(record)}>配貨</a>
      ) },
    ];
  }, [filter.viewMode]);

  const handleExportCsv = () => {
    const result = exportWarehouseTableCsv({ rows: tableData, filter, l2Hubs, l3Channels });
    if (!result.success) {
      message.warning(result.message);
      return;
    }
    message.success(`已匯出 ${result.count} 筆資料`);
  };

  return (
    <div className="virtual-warehouse-page">
      <div className="page-actions">
        <Button type="primary" icon={<UploadOutlined />}>匯入配貨單</Button>
        <Button type="primary" icon={<DownloadOutlined />} onClick={handleExportCsv}>匯出</Button>
        <Button type="primary" icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>通路分組設定</Button>
        <Button icon={<FilterOutlined />}>篩選</Button>
      </div>
      <div className="filter-panel">
        <div className="filter-grid">
          <label className="filter-field col-6"><span className="filter-label">SKU</span><Input placeholder="輸入 SKU" /></label>
          <HierarchyFilterPanel filter={filter} l2Hubs={l2Hubs} l2Options={l2Options} l3Options={l3Options} l3Channels={l3Channels}
            onViewModeChange={handleViewModeChange} onL2Change={handleL2Change} onL3Change={handleL3Change} />
          <label className="filter-field col-6"><span className="filter-label">商品名稱</span><Input /></label>
          <label className="filter-field col-6">
            <span className="filter-label">品牌</span>
            <Select allowClear showSearch placeholder="請選擇品牌" value={brandFilter} options={BRAND_OPTIONS}
              onChange={setBrandFilter} optionFilterProp="label"
              filterOption={(input, option) => String(option?.label ?? '').toLowerCase().includes(input.trim().toLowerCase())} />
          </label>
          <label className="filter-field col-6"><span className="filter-label">效期</span><RangePicker placeholder={['開始日期', '結束日期']} /></label>
          <label className="filter-field col-6"><span className="filter-label">批號</span><Input /></label>
          <div className="filter-actions col-12">
            <Button onClick={() => { resetFilter(); setBrandFilter(undefined); }}>清除篩選條件</Button>
            <Button type="primary">搜尋</Button>
          </div>
        </div>
      </div>
      <div className="table-toolbar">
        <div className="table-toolbar-left">
          <Button type="primary" disabled={selectedRowKeys.length === 0} onClick={() => setBulkAllocationOpen(true)}>批量配貨</Button>
          <Button onClick={() => setSelectedRowKeys([])}>清除選擇</Button>
        </div>
        <div className="table-toolbar-right">總共 {tableData.length} 筆，每頁顯示<Select value={pageSize} onChange={setPageSize} className="page-size-select" options={[{ value: 20, label: '20' }, { value: 50, label: '50' }, { value: 100, label: '100' }]} />筆</div>
      </div>
      <Table rowSelection={{ columnWidth: 48, selectedRowKeys, onChange: setSelectedRowKeys }}
        expandable={expandable} columns={columns} dataSource={tableData} pagination={false} size="small" className="warehouse-table" />
      <BulkAllocationModal open={bulkAllocationOpen} selectedRows={selectedRows} filter={filter} l2Hubs={l2Hubs} l3Channels={l3Channels}
        onClose={() => setBulkAllocationOpen(false)} onConfirm={() => { message.success('批量配貨已提交'); setSelectedRowKeys([]); }} />
      <AllocationModal open={allocationProduct != null} product={allocationProduct} filter={filter} l2Hubs={l2Hubs} l3Channels={l3Channels}
        onClose={() => setAllocationProduct(null)} onConfirm={() => message.success('配貨已提交')} />
      <L2HubManagementModal open={settingsOpen} l2Hubs={l2Hubs} l3Channels={l3Channels} loading={loading}
        onClose={() => setSettingsOpen(false)} onSave={saveL2Hub} onDelete={deleteL2Hub} detectConflicts={detectConflicts} />
    </div>
  );
}

function App() {
  return (
    <ConfigProvider locale={antd.locale?.zhTW} theme={{ token: { colorPrimary: '#1890ff', borderRadius: 2, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", "Microsoft JhengHei", sans-serif' } }}>
      <Layout className="app-layout">
        <Header className="app-header"><span className="app-header-logo">UrMart</span></Header>
        <Layout>
          <Sider width={200} className="app-sider">
            <Menu mode="inline" defaultOpenKeys={['common', 'distribution']} selectedKeys={['virtual-warehouse']} items={menuItems} />
          </Sider>
          <Content className="app-content"><VirtualWarehousePage /></Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
