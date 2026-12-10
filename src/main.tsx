import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CharacterCard, ZhuyinChar, type CardSettings, type Mask } from './cards';
import { defaultGrade, type Lesson } from './model';
import initialLessons from '../data/lessons.json';
import './styles.css';

const storageKey = 'zhuyin-study-lessons-v1';
const initial = initialLessons as Lesson[];
const Admin = lazy(() => import('./admin'));

function readLessons() {
  try {
    const saved = localStorage.getItem(storageKey);
    const lessons: Lesson[] = saved ? JSON.parse(saved) : initial;
    return Array.isArray(lessons) && lessons.length && lessons.every(lesson => Array.isArray(lesson.characters)) ? lessons : initial;
  } catch {
    return initial;
  }
}

const printQuery = new URLSearchParams(location.search);
const isPrintView = printQuery.get('print') === '1';
const requestedLesson = Number(printQuery.get('lesson')) || 1;

function PrintBook({ lessons, settings }: { lessons: Lesson[]; settings: CardSettings }) {
  return <div className="print-deck">{lessons.flatMap(lesson => {
    const cards = lesson.characters;
    // Keep the worksheets balanced, including the last page of each lesson.
    const pageCount = Math.ceil(cards.length / 8);
    return Array.from({ length: pageCount }, (_, index) => (
      <section className="print-page" key={`${lesson.lesson_number}-${index}`}>
        <header className="sheet-header">
          <div><p>{lesson.grade}・國語</p><h1>{lesson.lesson_title}｜預習生字表</h1></div>
          <div className="sheet-fields">姓名 __________________<br />日期 __________________</div>
        </header>
        <div className={`sheet-grid ${settings.inline ? 'sheet-annotated' : ''}`}>
          {cards.slice(Math.floor(index * cards.length / pageCount), Math.floor((index + 1) * cards.length / pageCount)).map(entry => (
            <CharacterCard key={entry.id} entry={entry} settings={settings} />
          ))}
        </div>
        <footer className="sheet-footer"><span>楷書字型由中華民國教育部提供</span><span>{index + 1} / {pageCount}</span></footer>
      </section>
    ));
  })}</div>;
}

function App() {
  const [lessons, setLessons] = useState(readLessons);
  const [lessonIndex, setLesson] = useState(Math.max(0, lessons.findIndex(lesson => lesson.lesson_number === requestedLesson)));
  const [view, setView] = useState<'grid' | 'focus'>('grid');
  const [filter, setFilter] = useState<'all' | 'write' | 'read'>('all');
  const [position, setPosition] = useState(0);
  const [practice, setPractice] = useState(true);
  const [inline, setInline] = useState(false);
  const [mask, setMask] = useState<Mask>('none');
  const [admin, setAdmin] = useState(false);
  const [adminOpened, setAdminOpened] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printScope, setPrintScope] = useState(printQuery.get('scope') === 'all' ? 'all' : 'lesson');
  const [printPractice, setPrintPractice] = useState(printQuery.get('grid') !== '0');
  const [printInline, setPrintInline] = useState(printQuery.get('inline') === '1');
  const [status, setStatus] = useState('');

  const lesson = lessons[lessonIndex] ?? lessons[0];
  const writes = lesson.characters.filter(entry => entry.type === 'write').length;
  const reads = lesson.characters.length - writes;
  const visible = lesson.characters.filter(entry => filter === 'all' || entry.type === filter);
  const focused = visible[Math.min(position, visible.length - 1)];
  const preview = lesson.characters.find(entry => entry.zhuyin.symbols.length);
  const settings: CardSettings = { practice, inline, mask };

  useEffect(() => {
    document.body.classList.toggle('export-view', isPrintView);
  }, []);

  function save(next: Lesson[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStatus('');
    } catch {
      setStatus('瀏覽器無法保存草稿。請用「下載課程 JSON」保留修改。');
    }
    setLessons(next);
  }

  function switchLesson(index: number) {
    setLesson(index);
    setPosition(0);
    setStatus('');
  }

  function speak(entry: (typeof visible)[number]) {
    const voices = speechSynthesis.getVoices();
    const voice = voices.find(voice => /^zh[-_]TW$/i.test(voice.lang));
    if (!entry.words.length) {
      setStatus('請先補上造詞，朗讀時可利用詞語帶出正確讀音。');
      return;
    }
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance([...entry.words, entry.sentence.replace(/[【】]/g, '')].join('。'));
    speech.lang = 'zh-TW';
    if (voice) speech.voice = voice;
    speech.rate = 0.82;
    speech.onerror = event => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') setStatus('此裝置目前無法朗讀，請確認已安裝台灣華語語音。');
    };
    setStatus('');
    speechSynthesis.speak(speech);
  }

  function card(entry: (typeof visible)[number]) {
    return <CharacterCard key={entry.id} entry={entry} settings={settings}
      onSpeak={mask === 'none' && 'speechSynthesis' in window ? () => speak(entry) : undefined} />;
  }

  const printBook = <PrintBook lessons={printScope === 'all' ? lessons : [lesson]}
    settings={{ practice: printPractice, inline: printInline, mask: 'none' }} />;
  if (isPrintView) return printBook;

  return <>
    <div className="app-shell">
      <header className="site-header">
        <div className="brand"><span className="brand-icon" aria-hidden="true">字</span><div>
          <div className="brand-name">二下生字預習</div><div className="brand-detail">國語學習筆記</div>
        </div></div>
        <div className="header-actions">
          <button type="button" className="quiet" onClick={() => { setAdminOpened(true); setAdmin(!admin); }}>{admin ? '返回預習' : '教材管理'}</button>
          {!admin && <button type="button" className="primary" onClick={() => setPrintOpen(true)}>列印學習單</button>}
        </div>
      </header>

      {status && <p className="status-line" role="status">{status}</p>}
      {adminOpened && <div hidden={!admin}><Suspense fallback={<p>正在開啟教材管理…</p>}><Admin lessons={lessons} save={save} reset={() => {
        setLesson(0); setPosition(0); save(initial);
      }} /></Suspense></div>}
      {!admin && <main className="workspace">
        <aside className="lesson-rail">
          <h2>課次目錄</h2>
          <nav aria-label="課次目錄" className="lesson-list">
            {lessons.map((item, index) => <button key={item.lesson_number} type="button"
              className={index === lessonIndex ? 'active' : ''} aria-current={index === lessonIndex ? 'page' : undefined}
              onClick={() => switchLesson(index)}>
              <span className="lesson-number">{String(item.lesson_number).padStart(2, '0')}</span>
              <span>{item.lesson_title}</span><span className="lesson-arrow" aria-hidden="true">›</span>
            </button>)}
          </nav>
        </aside>
        <div className="lesson-main">
          <section className="lesson-banner" aria-labelledby="lesson-title">
            <div className="banner-copy">
              <p className="grade">{lesson.grade === defaultGrade ? '二年級下學期' : lesson.grade} · 國語</p>
              <h1 id="lesson-title">{lesson.lesson_title}</h1>
              <p className="banner-description">看生字、讀注音，再用新詞說一句話。</p>
              <div className="banner-counts"><span>{writes} 個習寫字</span><span>{reads} 個認讀字</span></div>
            </div>
            {preview && mask === 'none' && <div className="banner-art" aria-hidden="true"><span className="banner-stamp">
              <ZhuyinChar char={preview.char} zhuyin={preview.zhuyin} practice />
            </span></div>}
          </section>
          <section className="lesson-content" aria-labelledby="cards-title">
            <div className="section-heading">
              <div><h2 id="cards-title">預習生字</h2><span className="item-count">{visible.length} 字</span></div>
              <div className="segments" role="group" aria-label="檢視模式">
              <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>卡片網格</button>
              <button type="button" aria-pressed={view === 'focus'} onClick={() => setView('focus')}>單字大卡</button>
              </div>
            </div>
            <div className="toolbar">
              <div className="filters" role="group" aria-label="字類">
                {([['all', '全部'], ['write', '習寫字'], ['read', '認讀字']] as const).map(([value, label]) =>
                  <button type="button" key={value} aria-pressed={filter === value} onClick={() => {
                    setFilter(value); setPosition(0);
                  }}>{label}</button>)}
              </div>
              <div className="study-options">
                <label><input type="checkbox" checked={practice} onChange={event => setPractice(event.target.checked)} />十字格</label>
                <label><input type="checkbox" checked={inline} onChange={event => setInline(event.target.checked)} />例句與造詞注音</label>
                <select aria-label="自我測驗" value={mask} onChange={event => setMask(event.target.value as Mask)}>
                  <option value="none">自測關閉</option><option value="char">遮住國字</option><option value="zhuyin">遮住注音</option>
                </select>
              </div>
            </div>
            {!visible.length && <p className="empty">這一課沒有{filter === 'read' ? '認讀字' : '可顯示的生字'}。</p>}
            {view === 'grid' ? <div className="cards">{visible.map(card)}</div> : focused && <>
              <div className="focus-card">{card(focused)}</div>
              <div className="pager">
                <button type="button" disabled={position === 0} onClick={() => setPosition(position - 1)}>← 上一字</button>
                <span aria-live="polite">{position + 1} / {visible.length}</span>
                <button type="button" disabled={position >= visible.length - 1} onClick={() => setPosition(position + 1)}>下一字 →</button>
              </div>
            </>}
          </section>
        </div>
      </main>}
      <footer className="site-footer">
        <span>國字字型由中華民國教育部提供</span>
        <a href="https://stroke-order.learningweb.moe.edu.tw/?la=0" target="_blank" rel="noreferrer">教育部筆順查詢 ↗</a>
      </footer>
      {printOpen && <PrintDialog onClose={() => setPrintOpen(false)} onPrint={async () => {
        await document.fonts.load('24px EduKai', '生字ㄅㄧˊ');
        await document.fonts.ready;
        window.print();
      }} scope={printScope} setScope={setPrintScope} practice={printPractice}
        setPractice={setPrintPractice} inline={printInline} setInline={setPrintInline}
        title={lesson.lesson_title} count={lessons.length} />}
    </div>
    {!admin && printBook}
  </>;
}

function PrintDialog(props: {
  onClose: () => void; onPrint: () => Promise<void>; scope: string;
  setScope: (scope: string) => void; practice: boolean; setPractice: (value: boolean) => void;
  inline: boolean; setInline: (value: boolean) => void; title: string; count: number;
}) {
  return <dialog ref={element => { if (element && !element.open) element.showModal(); }} onCancel={props.onClose}>
    <header><h2>列印學習單</h2><button type="button" className="quiet" onClick={props.onClose} aria-label="關閉">✕</button></header>
    <p>使用 A4 直式紙張。若要下載 PDF，請在列印視窗選擇「另存為 PDF」。</p>
    <fieldset>
      <legend>列印範圍</legend>
      <label><input type="radio" name="scope" checked={props.scope === 'lesson'} onChange={() => props.setScope('lesson')} />本課 · {props.title}</label>
      <label><input type="radio" name="scope" checked={props.scope === 'all'} onChange={() => props.setScope('all')} />整學期 · {props.count} 課</label>
    </fieldset>
    <label><input type="checkbox" checked={props.practice} onChange={event => props.setPractice(event.target.checked)} />顯示十字練習格</label>
    <label><input type="checkbox" checked={props.inline} onChange={event => props.setInline(event.target.checked)} />造詞與造句標示本字注音</label>
    <div className="dialog-actions"><button type="button" className="primary" onClick={() => void props.onPrint()}>列印或儲存 PDF</button></div>
  </dialog>;
}

createRoot(document.getElementById('root')!).render(<App />);
