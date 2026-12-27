import { useState } from 'react';

export function EssayDraft({
  owner,
  disabled,
  attach,
  onEdit,
}: {
  owner: string;
  disabled: boolean;
  attach: (file: File) => void;
  onEdit: () => void;
}) {
  const key = 'night27-draft:' + owner;
  const [draft, setDraft] = useState(() => {
    try {
      return localStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  });
  const [persistent, setPersistent] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const words = draft.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

  function update(text: string) {
    onEdit();
    setDraft(text);
    setConfirm(false);
    try {
      if (text) localStorage.setItem(key, text);
      else localStorage.removeItem(key);
      setPersistent(true);
    } catch {
      setPersistent(false);
    }
  }
  const file = () => new File([draft], '26PM-essay.txt', { type: 'text/plain;charset=utf-8' });
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file());
    link.download = '26PM-essay.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  return (
    <div className="draft">
      <label htmlFor="essay">Черновик эссе</label>
      <textarea
        id="essay"
        value={draft}
        placeholder="Начни писать здесь…"
        onChange={(e) => update(e.target.value)}
      />
      <div id="counter">
        Слов — {words}
        {words < 200 ? ' из 200' : ' · Минимум набран'}
      </div>
      <div className="actions">
        <button
          type="button"
          className="btn primary"
          disabled={disabled || words < 200}
          onClick={() => attach(file())}
        >
          Прикрепить текст
        </button>
        <button type="button" className="btn" disabled={!words} onClick={download}>
          Скачать TXT
        </button>
        <button
          type="button"
          className="btn"
          disabled={!draft}
          onClick={() => (confirm ? update('') : setConfirm(true))}
        >
          {confirm ? 'Точно удалить?' : 'Очистить'}
        </button>
      </div>
      <p id="status">
        {persistent
          ? 'Черновик сохраняется только в этом браузере. После правок прикрепи текст заново.'
          : 'Сохранение недоступно. Скачай текст перед выходом.'}
      </p>
    </div>
  );
}
