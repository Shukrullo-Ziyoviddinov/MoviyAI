const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript');
function harness(native = false, width = 400, manage = false) {
  const state = [], refs = []; let i = 0, r = 0, deleted = [], opened = [], navigated = [], owner = 'owner';
  const rows = [{ id: 'one', title: 'My film', pinned: true }, { id: 'two', title: 'Other film' }];
  const chat = { owner: 'owner', initialized: true, conversations: rows, deleteConversation: async id => { deleted.push(id); chat.conversations = rows.filter(row => row.id !== id); return true; }, openChat: async id => { opened.push(id); return true; } };
  chat.deleteAllConversations = async () => { deleted.push('*'); chat.conversations = []; return true; };
  chat.deleteUserUploads = async () => { deleted.push('user-media'); return true; };
  const mocks = {
    react: { useState(initial) { const index = i++; if (!(index in state)) state[index] = initial; return [state[index], value => { state[index] = value; }]; }, useRef(initial) { return refs[r++] ?? (refs[r - 1] = { current: initial }); }, useEffect() {} },
    'next/navigation': { useRouter: () => ({ push: url => navigated.push(url) }) },
    '@/components/chat/chat-state': { useChat: () => chat },
    '@/components/auth/auth-state': { useAuth: () => ({ profile: { id: owner } }) },
    '@/components/theme/theme-state': { useTheme: () => ({ colors: {} }) }, '@/src/stores/useThemeStore': { useTheme: () => ({ colors: {} }) },
    '@/i18n/useT': { useT: () => key => key }, 'react-i18next': { useTranslation: () => ({ t: key => key }) },
    './SettingsHeader': { SettingsHeader: 'header' }, './DeleteConversationModal': { DeleteConversationModal: 'confirm' },
    '@/components/settings/SettingsHeader': { SettingsHeader: 'header' },
    '@/components/settings/DeleteConversationModal': { DeleteConversationModal: 'confirm' },
    '@/components/settings/DataManageConfirmModal': { DataManageConfirmModal: 'confirm' },
    '@/components/settings/DataManageRow': { DataManageRow: 'data-row' },
    '@/api/media-search': { clearSearchHistory: async () => { deleted.push('search-history'); return { pending: true }; } },
    '@/api/wishlist': { clearWishlistMovies: async () => { deleted.push('wishlist'); return { removedCount: 2 }; } },
    'react-native': { FlatList: 'list', Pressable: 'button', Text: 'text', View: 'view', useWindowDimensions: () => ({ width }) },
    'react-native-svg': { __esModule: true, default: 'svg', Path: 'path' },
    'expo-router': { router: { push: url => navigated.push(url) } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/components/icons': { ChevronLeftIcon: 'back' },
    '@/src/stores/useChatStore': { useChatStore: select => select(chat) },
    '@/src/stores/useAuthStore': { useAuthStore: select => select({ profile: { id: owner }, requireAuth() {} }) },
    '@/src/stores/useSideMenuStore': {},
  };
  const file = manage ? 'src/app/data-manage/page.tsx' : native ? '../clientNative/components/settings/SavedConversationsPage.tsx' : 'src/components/settings/SavedConversationsPage.tsx';
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} }; new Function('require', 'module', 'exports', code)(name => mocks[name] ?? require(name), module, module.exports);
  const render = () => { i = 0; r = 0; return manage ? module.exports.default() : module.exports.SavedConversationsPage(); };
  return { render, chat, deleted, opened, navigated, setOwner(value) { owner = value; } };
}
function elements(node) { if (!node || typeof node !== 'object') return []; if (Array.isArray(node)) return node.flatMap(elements); return [node, ...elements(node.props?.children)]; }
test('web trash asks for confirmation; cancel preserves chat, confirm uses the shared deletion action', async () => {
  const h = harness(false, 1200); let nodes = elements(h.render());
  nodes.find(n => n.props?.['aria-label'] === 'savedConversations.delete').props.onClick();
  let modal = elements(h.render()).find(n => n.type === 'confirm'); assert.equal(h.deleted.length, 0);
  modal.props.onCancel(); assert.equal(elements(h.render()).some(n => n.type === 'confirm'), false);
  nodes = elements(h.render()); nodes.find(n => n.props?.['aria-label'] === 'savedConversations.delete').props.onClick();
  modal = elements(h.render()).find(n => n.type === 'confirm'); modal.props.onConfirm(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.deleted, ['one']); assert.equal(elements(h.render()).some(n => n.type === 'confirm'), false);
});
test('native mobile long press opens confirmation without navigating, and no trash buttons are rendered', () => {
  const h = harness(true); const list = elements(h.render()).find(n => n.type === 'list');
  const row = elements(list.props.renderItem({ item: list.props.data[0] }));
  assert.equal(row.some(n => n.props?.accessibilityLabel === 'savedConversations.delete'), false);
  const button = row.find(n => n.props?.onLongPress); button.props.onPressIn(); button.props.onLongPress(); button.props.onPress();
  assert.equal(h.opened.length, 0); assert.equal(elements(h.render()).find(n => n.type === 'confirm').props.title, 'My film');
  h.setOwner('different-owner'); assert.equal(elements(h.render()).find(n => n.type === 'list').props.data.length, 0);
  assert.equal(elements(h.render()).some(n => n.type === 'confirm'), false);
});
test('native desktop shows a separate delete control; ordinary tap opens the selected chat', async () => {
  const h = harness(true, 1200); const list = elements(h.render()).find(n => n.type === 'list');
  const row = elements(list.props.renderItem({ item: list.props.data[1] }));
  assert.ok(row.find(n => n.props?.accessibilityLabel === 'savedConversations.delete'));
  row.find(n => n.props?.delayLongPress).props.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.opened, ['two']); assert.deepEqual(h.navigated, ['/']); assert.equal(h.deleted.length, 0);
});
test('data management clears history only after Yes; opening and cancelling the modal preserves every chat', async () => {
  const h = harness(false, 1200, true);
  const open = () => elements(h.render()).find(n => n.type === 'data-row' && n.props.title === 'dataManage.chatsTitle').props.onPress();
  open(); let modal = elements(h.render()).find(n => n.type === 'confirm');
  assert.equal(h.deleted.length, 0); assert.equal(modal.props.message, 'dataManage.chatsModalBody');
  modal.props.onCancel(); assert.equal(h.deleted.length, 0);
  assert.equal(elements(h.render()).some(n => n.type === 'confirm'), false);
  open(); modal = elements(h.render()).find(n => n.type === 'confirm'); modal.props.onConfirm();
  await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(h.deleted, ['*']);
  assert.equal(elements(h.render()).some(n => n.type === 'confirm'), false);
});
test('clearing Search history requires confirmation and never calls conversation deletion', async () => {
  const h = harness(false, 1200, true);
  const open = () => elements(h.render()).find(n => n.type === 'data-row' && n.props.title === 'dataManage.searchesTitle').props.onPress();
  open(); let modal = elements(h.render()).find(n => n.type === 'confirm');
  assert.equal(modal.props.message, 'dataManage.searchesModalBody'); assert.equal(h.deleted.length, 0);
  modal.props.onCancel(); assert.equal(h.deleted.length, 0);
  open(); modal = elements(h.render()).find(n => n.type === 'confirm'); modal.props.onConfirm();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.deleted, ['search-history']); assert.equal(h.chat.conversations.length, 2);
});
test('uploaded files confirmation only clears user media and leaves chats and Search history intact', async () => {
  const h=harness(false,1200,true);
  const open=()=>elements(h.render()).find(n=>n.type==='data-row'&&n.props.title==='dataManage.mediaTitle').props.onPress();
  open(); let modal=elements(h.render()).find(n=>n.type==='confirm');
  assert.equal(modal.props.message,'dataManage.userMediaModalBody'); assert.equal(h.deleted.length,0);
  modal.props.onCancel(); assert.equal(h.deleted.length,0);
  open(); modal=elements(h.render()).find(n=>n.type==='confirm'); modal.props.onConfirm();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(h.deleted,['user-media']); assert.equal(h.chat.conversations.length,2);
});
test('saved movies confirmation clears only wishlist after Yes, and cancelling preserves everything', async () => {
  const h=harness(false,1200,true);
  const open=()=>elements(h.render()).find(n=>n.type==='data-row'&&n.props.title==='dataManage.favoritesTitle').props.onPress();
  open(); let modal=elements(h.render()).find(n=>n.type==='confirm');
  assert.equal(modal.props.title,'dataManage.favoritesModalTitle'); assert.equal(modal.props.message,'dataManage.favoritesModalBody');
  modal.props.onCancel(); assert.equal(h.deleted.length,0);
  open(); modal=elements(h.render()).find(n=>n.type==='confirm'); modal.props.onConfirm();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(h.deleted,['wishlist']); assert.equal(h.chat.conversations.length,2);
  assert.equal(elements(h.render()).some(n=>n.type==='confirm'),false);
});
