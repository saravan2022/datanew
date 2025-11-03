const MENU_STORAGE_KEY = 'restaurant-menu-items';
const ORDERS_STORAGE_KEY = 'restaurant-orders';
const ORDER_COUNTER_KEY = 'restaurant-order-counter';

const createId = () =>
  (globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

const storage = (() => {
  try {
    if (!('localStorage' in globalThis) || !globalThis.localStorage) {
      throw new Error('localStorage is not available');
    }
    const testKey = '__restaurant_storage_test__';
    globalThis.localStorage.setItem(testKey, '1');
    globalThis.localStorage.removeItem(testKey);
    return globalThis.localStorage;
  } catch (error) {
    console.warn('Local storage unavailable, falling back to in-memory store.', error);
    const memoryStore = new Map();
    return {
      getItem(key) {
        return memoryStore.has(key) ? memoryStore.get(key) : null;
      },
      setItem(key, value) {
        memoryStore.set(key, String(value));
      },
      removeItem(key) {
        memoryStore.delete(key);
      },
    };
  }
})();

const defaultMenuItems = [
  { id: createId(), name: 'Idly', category: 'Breakfast', price: 25 },
  { id: createId(), name: 'Dosa', category: 'Breakfast', price: 45 },
  { id: createId(), name: 'Puttu', category: 'Breakfast', price: 35 },
  { id: createId(), name: 'Idi Appam', category: 'Breakfast', price: 40 },
  { id: createId(), name: 'Appam', category: 'Breakfast', price: 38 },
];

// State
let menuItems = loadMenuItems();
let cartItems = [];
let orders = loadOrders();
let currentReceipt = null;

// Elements
const menuTableBody = document.querySelector('#menu-table-body');
const addItemBtn = document.querySelector('#add-item-btn');
const itemDialog = document.querySelector('#item-dialog');
const itemForm = document.querySelector('#item-form');
const itemFormTitle = document.querySelector('#item-form-title');
const cancelItemBtn = document.querySelector('#cancel-item-btn');

const cartTable = document.querySelector('#cart-table');
const cartTableBody = document.querySelector('#cart-table-body');
const cartEmptyState = document.querySelector('#cart-empty-state');
const cartSummary = document.querySelector('.cart-summary');
const cartTotal = document.querySelector('#cart-total');
const clearCartBtn = document.querySelector('#clear-cart-btn');
const checkoutBtn = document.querySelector('#checkout-btn');

const receiptBody = document.querySelector('#receipt-body');
const printReceiptBtn = document.querySelector('#print-receipt-btn');

const reportMonthInput = document.querySelector('#report-month');
const reportSummary = document.querySelector('#report-summary');
const reportTable = document.querySelector('#report-table');
const reportTableBody = document.querySelector('#report-table-body');
const reportMonthTotal = document.querySelector('#report-month-total');

// Initial render
renderMenu();
renderCart();
initializeReportMonth();
renderReport();
renderReceipt();

// Event bindings
addItemBtn.addEventListener('click', () => openItemDialog());
cancelItemBtn.addEventListener('click', closeItemDialog);

itemForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(itemForm);
  const id = formData.get('id') || createId();
  const name = formData.get('name').trim();
  const category = formData.get('category').trim() || 'General';
  const price = parseFloat(formData.get('price'));

  if (!name || Number.isNaN(price) || price < 0) {
    alert('Please provide valid item details.');
    return;
  }

  const existingIndex = menuItems.findIndex((item) => item.id === id);
  const payload = { id, name, category, price };

  if (existingIndex >= 0) {
    menuItems[existingIndex] = payload;
    cartItems = cartItems.map((cartItem) =>
      cartItem.id === id ? { ...cartItem, name: payload.name, price: payload.price } : cartItem,
    );
    renderCart();
  } else {
    menuItems.push(payload);
  }

  persistMenu();
  renderMenu();
  closeItemDialog();
});

clearCartBtn.addEventListener('click', () => {
  cartItems = [];
  renderCart();
});

checkoutBtn.addEventListener('click', () => {
  if (!cartItems.length) return;

  const orderNumber = getNextOrderNumber();
  const timestamp = new Date().toISOString();
  const total = cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const order = {
    id: orderNumber,
    timestamp,
    items: cartItems.map((item) => ({ ...item })),
    total,
  };

  orders.push(order);
  persistOrders();

  currentReceipt = order;
  renderReceipt();
  cartItems = [];
  renderCart();
  renderReport();

  alert(`Order #${orderNumber} created successfully!`);
});

printReceiptBtn.addEventListener('click', () => {
  if (!currentReceipt) return;
  window.print();
});

reportMonthInput.addEventListener('change', renderReport);

// Menu handling
function renderMenu() {
  menuTableBody.innerHTML = '';

  if (!menuItems.length) {
    menuTableBody.innerHTML = `<tr><td colspan="4" class="empty-state">No menu items. Add one to get started.</td></tr>`;
    return;
  }

  menuItems
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((item) => {
      const row = document.createElement('tr');
      row.innerHTML = `
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.category)}</td>
        <td class="numeric">${formatCurrency(item.price)}</td>
        <td>
          <div class="action-group">
            <button class="secondary" data-action="add-to-cart" data-id="${item.id}">Add</button>
            <button class="tertiary" data-action="edit" data-id="${item.id}">Edit</button>
            <button class="tertiary" data-action="delete" data-id="${item.id}">Delete</button>
          </div>
        </td>
      `;

      row.querySelector('[data-action="add-to-cart"]').addEventListener('click', () => addItemToCart(item.id));
      row.querySelector('[data-action="edit"]').addEventListener('click', () => openItemDialog(item));
      row.querySelector('[data-action="delete"]').addEventListener('click', () => deleteMenuItem(item.id));

      menuTableBody.appendChild(row);
    });
}

function openItemDialog(item) {
  if (item) {
    itemFormTitle.textContent = 'Edit Menu Item';
    itemForm.name.value = item.name;
    itemForm.category.value = item.category;
    itemForm.price.value = item.price;
    itemForm.id.value = item.id;
  } else {
    itemFormTitle.textContent = 'Add Menu Item';
    itemForm.reset();
    itemForm.id.value = '';
  }

  if (typeof itemDialog.showModal === 'function') {
    itemDialog.showModal();
  } else {
    itemDialog.setAttribute('open', '');
  }
  itemForm.name.focus();
}

function closeItemDialog() {
  itemForm.reset();
  itemForm.id.value = '';
  if (typeof itemDialog.close === 'function') {
    itemDialog.close();
  } else {
    itemDialog.removeAttribute('open');
  }
}

function deleteMenuItem(id) {
  const item = menuItems.find((entry) => entry.id === id);
  if (!item) return;

  if (!confirm(`Delete ${item.name}?`)) {
    return;
  }

  menuItems = menuItems.filter((entry) => entry.id !== id);
  persistMenu();
  renderMenu();

  cartItems = cartItems.filter((cartItem) => cartItem.id !== id);
  renderCart();
}

function addItemToCart(itemId) {
  const menuItem = menuItems.find((item) => item.id === itemId);
  if (!menuItem) return;

  const existing = cartItems.find((item) => item.id === itemId);
  if (existing) {
    existing.quantity += 1;
  } else {
    cartItems.push({ id: menuItem.id, name: menuItem.name, price: menuItem.price, quantity: 1 });
  }

  renderCart();
}

// Cart handling
function renderCart() {
  cartTableBody.innerHTML = '';

  if (!cartItems.length) {
    cartEmptyState.hidden = false;
    cartTable.hidden = true;
    cartSummary.hidden = true;
    clearCartBtn.disabled = true;
    checkoutBtn.disabled = true;
    cartTotal.textContent = formatCurrency(0);
    return;
  }

  cartEmptyState.hidden = true;
  cartTable.hidden = false;
  cartSummary.hidden = false;
  clearCartBtn.disabled = false;
  checkoutBtn.disabled = false;

  cartItems.forEach((item) => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${escapeHtml(item.name)}</td>
      <td class="numeric">
        <div class="quantity-control">
          <button type="button" class="tertiary" data-action="decrement">-</button>
          <span>${item.quantity}</span>
          <button type="button" class="tertiary" data-action="increment">+</button>
        </div>
      </td>
      <td class="numeric">${formatCurrency(item.price)}</td>
      <td class="numeric">${formatCurrency(item.price * item.quantity)}</td>
      <td>
        <div class="action-group">
          <button class="tertiary" data-action="remove">Remove</button>
        </div>
      </td>
    `;

    const decrementBtn = row.querySelector('[data-action="decrement"]');
    const incrementBtn = row.querySelector('[data-action="increment"]');
    const removeBtn = row.querySelector('[data-action="remove"]');

    decrementBtn.addEventListener('click', () => updateCartQuantity(item.id, item.quantity - 1));
    incrementBtn.addEventListener('click', () => updateCartQuantity(item.id, item.quantity + 1));
    removeBtn.addEventListener('click', () => removeFromCart(item.id));

    cartTableBody.appendChild(row);
  });

  const total = cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  cartTotal.textContent = formatCurrency(total);
}

function updateCartQuantity(id, nextQuantity) {
  const item = cartItems.find((entry) => entry.id === id);
  if (!item) return;

  if (nextQuantity <= 0) {
    cartItems = cartItems.filter((entry) => entry.id !== id);
  } else {
    item.quantity = nextQuantity;
  }

  renderCart();
}

function removeFromCart(id) {
  cartItems = cartItems.filter((item) => item.id !== id);
  renderCart();
}

// Receipt
function renderReceipt() {
  if (!currentReceipt) {
    receiptBody.innerHTML = '<p class="empty-state">No receipt generated yet.</p>';
    printReceiptBtn.disabled = true;
    return;
  }

  const { id, timestamp, items, total } = currentReceipt;
  const date = new Date(timestamp);
  const formattedDate = date.toLocaleString();

  const rows = items
    .map(
      (item) => `
        <tr>
          <td>${escapeHtml(item.name)}</td>
          <td>${item.quantity}</td>
          <td class="numeric">${formatCurrency(item.price)}</td>
          <td class="numeric">${formatCurrency(item.price * item.quantity)}</td>
        </tr>
      `,
    )
    .join('');

  receiptBody.innerHTML = `
    <h3>Order Receipt</h3>
    <p><strong>Order #:</strong> ${id}</p>
    <p><strong>Date:</strong> ${escapeHtml(formattedDate)}</p>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Qty</th>
          <th class="numeric">Price</th>
          <th class="numeric">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="3">Grand Total</td>
          <td class="numeric">${formatCurrency(total)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  printReceiptBtn.disabled = false;
}

// Report
function initializeReportMonth() {
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  reportMonthInput.value = month;
}

function renderReport() {
  const monthValue = reportMonthInput.value;
  if (!monthValue) {
    reportSummary.textContent = 'Select a month to view the sales report.';
    reportSummary.classList.add('empty-state');
    reportTable.hidden = true;
    return;
  }

  const [year, month] = monthValue.split('-').map(Number);
  const filtered = orders.filter((order) => {
    const date = new Date(order.timestamp);
    return date.getFullYear() === year && date.getMonth() + 1 === month;
  });

  if (!filtered.length) {
    reportSummary.textContent = 'No sales recorded for the selected month yet.';
    reportSummary.classList.add('empty-state');
    reportTable.hidden = true;
    reportTableBody.innerHTML = '';
    reportMonthTotal.textContent = formatCurrency(0);
    return;
  }

  reportSummary.classList.remove('empty-state');
  reportSummary.innerHTML = `
    <strong>${filtered.length}</strong> order${filtered.length > 1 ? 's' : ''} ?
    Total revenue <strong>${formatCurrency(
      filtered.reduce((acc, order) => acc + order.total, 0),
    )}</strong>
  `;

  reportTable.hidden = false;
  reportTableBody.innerHTML = '';

  filtered
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    .forEach((order) => {
      const date = new Date(order.timestamp);
      const row = document.createElement('tr');
      row.innerHTML = `
        <td>${escapeHtml(date.toLocaleDateString())}</td>
        <td>${order.id}</td>
        <td class="numeric">${order.items.reduce((acc, item) => acc + item.quantity, 0)}</td>
        <td class="numeric">${formatCurrency(order.total)}</td>
      `;
      reportTableBody.appendChild(row);
    });

  const monthlyTotal = filtered.reduce((acc, order) => acc + order.total, 0);
  reportMonthTotal.textContent = formatCurrency(monthlyTotal);
}

// Storage helpers
function loadMenuItems() {
  try {
    const data = storage.getItem(MENU_STORAGE_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length) {
        return parsed;
      }
    }
  } catch (error) {
    console.error('Failed to parse menu items from storage', error);
  }

  persistMenu(defaultMenuItems);
  return [...defaultMenuItems];
}

function persistMenu(items = menuItems) {
  storage.setItem(MENU_STORAGE_KEY, JSON.stringify(items));
}

function loadOrders() {
  try {
    const data = storage.getItem(ORDERS_STORAGE_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (error) {
    console.error('Failed to parse orders from storage', error);
  }
  return [];
}

function persistOrders() {
  storage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
}

function getNextOrderNumber() {
  const current = Number(storage.getItem(ORDER_COUNTER_KEY) || '0') + 1;
  storage.setItem(ORDER_COUNTER_KEY, String(current));
  return current;
}

// Utils
function formatCurrency(value) {
  return `Rs ${value.toFixed(2)}`;
}

function escapeHtml(value) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return value.replace(/[&<>"']/g, (char) => map[char]);
}
