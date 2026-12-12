const KEY = 'bears.footballs';

export function createWallet(storage) {
  const get = () => {
    const n = Number(storage.getItem(KEY));
    return Number.isSafeInteger(n) && n >= 0 ? n : 0;
  };
  function add(n) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Expected whole footballs');
    const next = Math.min(Number.MAX_SAFE_INTEGER, get() + n);
    storage.setItem(KEY, String(next));
    return next;
  }
  function spend() {
    const balance = get();
    if (!balance) return false;
    storage.setItem(KEY, String(balance - 1));
    return true;
  }
  return { get, add, spend };
}
