const balanceEl = document.getElementById('balance');
const btnStart = document.getElementById('btnStart');
const btnStop = document.getElementById('btnStop');
const cashoutMultiplier = document.getElementById('cashoutMultiplier');
const cashoutValue = document.getElementById('cashoutValue');
const cashoutUnitRadios = document.querySelectorAll('input[name="cashoutUnit"]');
const choiceDelayEl = document.getElementById('choiceDelay');

async function refreshBalance() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !tab.url.includes('nuts.gg')) {
      balanceEl.textContent = 'Open nuts.gg';
      balanceEl.classList.add('unknown');
      return;
    }
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'GET_BALANCE' });
    if (res && res.balance) {
      balanceEl.textContent = res.balance.sol + ' SOL';
      balanceEl.classList.remove('unknown');
    } else {
      balanceEl.textContent = '—';
      balanceEl.classList.add('unknown');
    }
  } catch (e) {
    balanceEl.textContent = 'Reload the game page';
    balanceEl.classList.add('unknown');
  }
}

async function setAutomationUI(running) {
  btnStart.style.display = running ? 'none' : 'block';
  btnStop.style.display = running ? 'block' : 'none';
  chrome.runtime.sendMessage({ type: 'SET_AUTOMATION', enabled: running }).catch(() => {});
}

async function loadSettings() {
  const data = await chrome.storage.local.get([
    'cashoutMultiplier',
    'cashoutValue',
    'cashoutValueIsSol',
    'automationEnabled',
    'choiceDelayMs'
  ]);
  if (data.cashoutMultiplier != null) cashoutMultiplier.value = data.cashoutMultiplier;
  if (data.cashoutValue != null) cashoutValue.value = data.cashoutValue;
  const isSol = data.cashoutValueIsSol === true;
  cashoutUnitRadios.forEach(r => { r.checked = r.value === (isSol ? 'sol' : 'usd'); });
  if (data.choiceDelayMs != null) choiceDelayEl.value = String(data.choiceDelayMs);
  await setAutomationUI(!!data.automationEnabled);
}

function saveThresholds() {
  const mult = cashoutMultiplier.value.trim();
  const val = cashoutValue.value.trim();
  const isSol = document.querySelector('input[name="cashoutUnit"]:checked').value === 'sol';
  const delay = parseInt(choiceDelayEl.value, 10) || 0;
  chrome.storage.local.set({
    cashoutMultiplier: mult || '',
    cashoutValue: val || '',
    cashoutValueIsSol: isSol,
    choiceDelayMs: delay
  });
}

btnStart.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.includes('nuts.gg')) {
      alert('Open the nuts.gg Hi-Lo page first.');
      return;
    }
    saveThresholds();
    await chrome.tabs.sendMessage(tab.id, { type: 'START_AUTOMATION' });
    await chrome.storage.local.set({ automationEnabled: true });
    await setAutomationUI(true);
  } catch (e) {
    alert('Reload the nuts.gg tab (F5 or Cmd+R), then try Start again. The extension only runs on pages loaded after it was installed.');
  }
});

btnStop.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'STOP_AUTOMATION' }).catch(() => {});
    await chrome.storage.local.set({ automationEnabled: false });
    await setAutomationUI(false);
  } catch (_) {}
});

cashoutMultiplier.addEventListener('change', saveThresholds);
cashoutValue.addEventListener('change', saveThresholds);
choiceDelayEl.addEventListener('change', saveThresholds);
cashoutUnitRadios.forEach(r => r.addEventListener('change', saveThresholds));

refreshBalance();
loadSettings();

// Refresh balance every 2s while popup is open
const balanceInterval = setInterval(refreshBalance, 2000);
window.addEventListener('unload', () => clearInterval(balanceInterval));
