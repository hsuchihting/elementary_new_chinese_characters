import { useState, type FormEvent } from 'react';
import { ZhuyinChar } from './cards';
import { importLessons } from './import-table';
import { defaultGrade, formatReading, parseReading, typeLabel, validateContent, type Lesson, type StudyCharacter } from './model';

type Suggested = { id: string; reading: string; words: string[]; sentence: string };

function download(lessons: Lesson[]) {
  const blob = new Blob([JSON.stringify(lessons, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'lessons.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function EditCard({ entry, lessonTitle, busy, save }: {
  entry: StudyCharacter; lessonTitle: string; busy: boolean; save: (entry: StudyCharacter) => void;
}) {
  const [reading, setReading] = useState(formatReading(entry.zhuyin));
  const [words, setWords] = useState(entry.words.join('、'));
  const [sentence, setSentence] = useState(entry.sentence);
  const [error, setError] = useState('');
  const parsed = parseReading(reading);
  const changed = reading !== formatReading(entry.zhuyin) || words !== entry.words.join('、') || sentence !== entry.sentence;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    const verified = data.get('approve') === 'yes';
    const terms = words.split(/[、,，\s]+/u).filter(Boolean);
    const example = sentence.trim();
    const error = verified ? (!parsed.symbols.length ? '請先填寫有效的注音。' : validateContent(entry.char, terms, example)) :
      reading.trim() && !parsed.symbols.length ? '請輸入一至三個注音符號，可附聲調。' : '';
    if (error) {
      setError(error);
      return;
    }
    const candidateReadings = [...new Set([...entry.zhuyin.candidate_readings, formatReading(parsed)].filter(Boolean))];
    save({
      ...entry, words: terms, sentence: example, verified,
      zhuyin: { ...parsed, is_polyphonic: candidateReadings.length > 1, candidate_readings: candidateReadings },
    });
    setError('');
  }

  return <form className="admin-panel editable" onSubmit={submit}>
    <header className="editable-header">
      <ZhuyinChar char={entry.char} zhuyin={{ ...entry.zhuyin, ...parsed }} />
      <small>{lessonTitle} · {typeLabel[entry.type]}</small>
      {entry.zhuyin.is_polyphonic && <span className="badge">破音字</span>}
      {entry.verified && !changed ? <span className="badge approved">已校對</span> : <span className="badge">待校對</span>}
    </header>
    {entry.zhuyin.candidate_readings.length > 0 && <label>辭典候選讀音
      <select disabled={busy} value={entry.zhuyin.candidate_readings.includes(reading) ? reading : ''} onChange={event => setReading(event.target.value)}>
        <option value="">請選讀音或手動輸入</option>
        {entry.zhuyin.candidate_readings.map(item => <option key={item}>{item}</option>)}
      </select>
    </label>}
    <label>注音<input disabled={busy} value={reading} onChange={event => setReading(event.target.value)} placeholder="例如 ㄑㄧㄥˊ" /></label>
    <label>造詞<input disabled={busy} value={words} onChange={event => setWords(event.target.value)} placeholder="用頓號分隔 2 至 3 個造詞" /></label>
    <label>造句<textarea disabled={busy} value={sentence} onChange={event => setSentence(event.target.value)} rows={2} placeholder="用【】標示一個造詞" /></label>
    {error && <p className="field-error" role="alert">{error}</p>}
    <footer>
      <button type="submit" disabled={busy || !changed}>儲存草稿</button>
      <button type="submit" className="primary" name="approve" value="yes" disabled={busy || (entry.verified && !changed)}>確認校對</button>
    </footer>
  </form>;
}

export default function Admin({ lessons, save, reset }: { lessons: Lesson[]; save: (next: Lesson[]) => void; reset: () => void }) {
  const [lessonFilter, setLessonFilter] = useState(0);
  const [polyphonic, setPolyphonic] = useState(true);
  const [unverified, setUnverified] = useState(true);
  const [grade, setGrade] = useState(lessons[0]?.grade ?? defaultGrade);
  const [file, setFile] = useState<File>();
  const [importDraft, setImportDraft] = useState<Lesson[]>();
  const [context, setContext] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const entries = lessons.flatMap(lesson => lesson.characters.map(entry => ({ lesson, entry })));
  const scoped = entries.filter(({ lesson }) => !lessonFilter || lessonFilter === lesson.lesson_number);
  const display = scoped.filter(({ entry }) => (!polyphonic || entry.zhuyin.is_polyphonic) && (!unverified || !entry.verified));
  const remaining = entries.filter(({ entry }) => entry.zhuyin.is_polyphonic && !entry.verified).length;
  const jobs = scoped.filter(({ entry }) => !entry.verified && (!entry.words.length || !entry.sentence || !entry.zhuyin.symbols.length));

  async function previewImport(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setImportDraft(undefined);
    setNotice('');
    try {
      setImportDraft(await importLessons(file, lessons, grade.trim() || defaultGrade));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '匯入失敗。');
    } finally {
      setBusy(false);
    }
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (busy || !jobs.length) return;
    setBusy(true);
    const suggestions = new Map<string, Suggested>();
    let failure = '';
    try {
      for (let index = 0; index < jobs.length; index += 12) {
        setNotice(`正在生成草稿，已處理 ${index}／${jobs.length} 字…`);
        const batch = jobs.slice(index, index + 12);
        const response = await fetch('/api/generate', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ context, entries: batch.map(({ lesson, entry }) => ({
            id: entry.id, grade: lesson.grade, lesson: lesson.lesson_title, char: entry.char,
            candidateReadings: entry.zhuyin.candidate_readings, reading: formatReading(entry.zhuyin),
            words: entry.words, sentence: entry.sentence,
          })) }),
        });
        const output = await response.json().catch(() => null);
        if (!response.ok || !output || !Array.isArray(output.entries)) {
          throw new Error(output?.error || '請先啟動本機教材服務並設定模型。');
        }
        const known = new Map(batch.map(({ entry }) => [entry.id, entry]));
        for (const item of output.entries as Suggested[]) {
          const original = known.get(item.id);
          if (!original || !Array.isArray(item.words) || item.words.some(word => typeof word !== 'string') ||
              typeof item.sentence !== 'string' || typeof item.reading !== 'string' || !parseReading(item.reading).symbols.length) continue;
          const options = original.zhuyin.candidate_readings;
          if (options.length && !options.includes(item.reading)) continue;
          const words = original.words.length ? original.words : item.words;
          const sentence = original.sentence || item.sentence;
          if (!validateContent(original.char, words, sentence)) suggestions.set(item.id, { ...item, words, sentence });
        }
      }
    } catch (error) {
      failure = error instanceof Error ? error.message : '生成失敗。';
    } finally {
      if (suggestions.size) {
        save(lessons.map(lesson => ({ ...lesson, characters: lesson.characters.map(entry => {
          const result = suggestions.get(entry.id);
          if (!result) return entry;
          const reading = formatReading(entry.zhuyin) || result.reading;
          const candidates = [...new Set([...entry.zhuyin.candidate_readings, reading])];
          return { ...entry, words: result.words, sentence: result.sentence, verified: false,
            zhuyin: { ...parseReading(reading), is_polyphonic: candidates.length > 1, candidate_readings: candidates } };
        }) })));
      }
      setBusy(false);
      setNotice(`已儲存 ${suggestions.size}／${jobs.length} 份待校對草稿。${failure ? ' ' + failure : ''}`);
    }
  }

  return <main className="admin">
    <h1>教材管理</h1>
    <p>目前有 {remaining} 個破音字待確認。修改會保存在此瀏覽器，可下載課程 JSON 交付版本更新。</p>
    {notice && <p className="status-line" role="status">{notice}</p>}
    <div className="admin-tools">
      <button type="button" onClick={() => download(lessons)}>下載課程 JSON</button>
      <button type="button" disabled={busy} onClick={() => {
        if (window.confirm('要恢復內建教材嗎？目前的匯入與修改會被取代。')) {
          reset(); setGrade(defaultGrade); setLessonFilter(0); setImportDraft(undefined); setNotice('已恢復內建教材。');
        }
      }}>恢復內建教材</button>
    </div>
    <details className="admin-panel">
      <summary>匯入生字表</summary>
      <form className="import-fields" onSubmit={previewImport}>
        <label>學期名稱<input value={grade} maxLength={40} onChange={event => { setGrade(event.target.value); setImportDraft(undefined); }} /></label>
        <label>DOC、DOCX、CSV 或 XLSX<input type="file" accept=".doc,.docx,.csv,.xlsx" onChange={event => {
          setFile(event.target.files?.[0]); setImportDraft(undefined);
        }} /></label>
        <button type="submit" disabled={!file || busy}>預覽匯入</button>
      </form>
      {importDraft && <div className="admin-tools">
        <span>找到 {importDraft.length} 課、{importDraft.reduce((sum, lesson) => sum + lesson.characters.length, 0)} 字。</span>
        <button type="button" disabled={busy} onClick={() => { save(importDraft); setLessonFilter(0); setUnverified(true); setPolyphonic(false); setImportDraft(undefined); setNotice('已更新此瀏覽器的教材。'); }}>套用並取代目前教材</button>
      </div>}
    </details>
    <details className="admin-panel">
      <summary>批次生成缺漏內容</summary>
      <form className="import-fields" onSubmit={generate}>
        <label>課文語境（選填）<textarea maxLength={3000} disabled={busy} value={context} onChange={event => setContext(event.target.value)} placeholder="可填入課文標題、用詞或讀音線索" /></label>
        <button type="submit" className="primary" disabled={busy || !jobs.length}>生成目前課次缺漏（{jobs.length} 字）</button>
      </form>
    </details>
    <div className="admin-panel admin-filters">
      <h2>校對清單</h2>
      <select aria-label="校對課次" disabled={busy} value={lessonFilter} onChange={event => setLessonFilter(Number(event.target.value))}>
        <option value={0}>全學期</option>
        {lessons.map(lesson => <option key={lesson.lesson_number} value={lesson.lesson_number}>{lesson.lesson_title}</option>)}
      </select>
      <label><input type="checkbox" checked={polyphonic} onChange={event => setPolyphonic(event.target.checked)} />只顯示破音字</label>
      <label><input type="checkbox" checked={unverified} onChange={event => setUnverified(event.target.checked)} />只顯示待校對</label>
      <small>{display.length} 字</small>
    </div>
    {display.length ? <div className="admin-list">{display.map(({ lesson, entry }) =>
      <EditCard key={`${entry.id}-${JSON.stringify(entry)}`} entry={entry} lessonTitle={lesson.lesson_title} busy={busy} save={updated =>
        save(lessons.map(item => item.lesson_number === lesson.lesson_number ?
          { ...item, characters: item.characters.map(character => character.id === entry.id ? updated : character) } : item))
      } />)}</div> : <p className="empty">目前沒有符合篩選條件的生字。</p>}
  </main>;
}
