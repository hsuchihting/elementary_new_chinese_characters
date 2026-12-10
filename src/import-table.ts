import { unzipSync, strFromU8 } from 'fflate';
import readings from '../data/readings.json';
import { defaultGrade, hanPattern, parseReading, type CharacterType, type Lesson } from './model';

const dictionary: Record<string, string[]> = readings;

export function csvRows(source: string) {
  if (!source.trim()) throw new Error('CSV 檔案沒有內容。');
  const text = source.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (char === ',' || char === '\n')) {
      rows.at(-1)!.push(field);
      field = '';
      if (char === '\n') rows.push([]);
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('CSV 有未關閉的引號。');
  rows.at(-1)!.push(field);
  return rows;
}

function xml(source: Uint8Array | undefined, name: string) {
  if (!source) throw new Error(`檔案缺少 ${name}。`);
  const parsed = new DOMParser().parseFromString(strFromU8(source), 'application/xml');
  if (parsed.querySelector('parsererror')) throw new Error(`無法解析 ${name}。`);
  return parsed;
}

function elements(parent: Document | Element, name: string) {
  return Array.from(parent.getElementsByTagNameNS('*', name));
}

function paragraphs(cell: Element) {
  return elements(cell, 'p').map(paragraph => elements(paragraph, 't').map(t => t.textContent ?? '').join('')).join(' ');
}

function wordTables(archive: Record<string, Uint8Array>) {
  return elements(xml(archive['word/document.xml'], 'Word 文件內容'), 'tbl').map(table =>
    elements(table, 'tr').map(row => elements(row, 'tc').map(paragraphs)));
}

function worksheetTables(archive: Record<string, Uint8Array>) {
  const shared = archive['xl/sharedStrings.xml'] ?
    elements(xml(archive['xl/sharedStrings.xml'], 'Excel 共用文字'), 'si')
      .map(item => elements(item, 't').map(t => t.textContent ?? '').join('')) : [];
  return Object.keys(archive).filter(path => /^xl\/worksheets\/[^/]+\.xml$/u.test(path)).sort()
    .map(path => elements(xml(archive[path], path), 'row').map(row => {
      const result: string[] = [];
      for (const cell of elements(row, 'c')) {
        const reference = cell.getAttribute('r')?.match(/^[A-Z]+/u)?.[0] ?? '';
        const column = [...reference].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0);
        const type = cell.getAttribute('t');
        const value = elements(cell, 'v')[0]?.textContent ?? '';
        const content = type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ?
          elements(cell, 't').map(t => t.textContent ?? '').join('') : value;
        result[column ? column - 1 : result.length] = content;
      }
      return result;
    }));
}

function makeLessons(tables: string[][][], existing: Lesson[], grade: string) {
  const headings = [
    ['課次', '課別', '課程', 'lesson', 'lesson_number'], ['習寫字', '書寫字', 'write'],
    ['認讀字', '識讀字', 'read'],
  ];
  for (const rows of tables) {
    const header = rows.findIndex(row => headings.every(aliases =>
      row.some(cell => aliases.includes(cell.replace(/\s/gu, '').toLowerCase()))));
    if (header < 0) continue;
    const columns = headings.map(aliases => rows[header].findIndex(cell =>
      aliases.includes(cell.replace(/\s/gu, '').toLowerCase())));
    const titles = new Set<string>();
    const visible = rows.slice(header + 1).filter(row => row.some(cell => cell.trim()));
    if (!visible.length) throw new Error('找到課次欄位，但沒有可匯入的資料列。');
    return visible.map((row, index): Lesson => {
      const [lessonCol, writeCol, readCol] = columns;
      const label = row[lessonCol]?.trim();
      if (!label) throw new Error(`第 ${header + index + 2} 列缺少課次。`);
      const title = /^\d+$/u.test(label) ? `第 ${Number(label)} 課` : label;
      if (titles.has(title)) throw new Error(`課次重複：${title}`);
      titles.add(title);
      const lessonNumber = index + 1;
      const prior = existing.find(item => item.lesson_title === title && item.grade === grade);
      const characters = ([['write', writeCol], ['read', readCol]] as const).flatMap(([type, column]) =>
        [...(row[column] ?? '')].filter(char => hanPattern.test(char)).map((char, offset) => {
          const id = `L${String(lessonNumber).padStart(2, '0')}-${type === 'write' ? 'W' : 'R'}${String(offset + 1).padStart(2, '0')}`;
          const old = prior?.characters.find(entry => entry.char === char && entry.type === type);
          const candidates = dictionary[char] ?? [];
          return old ? { ...old, id } : newEntry(id, char, type, candidates);
        }));
      if (!characters.length) throw new Error(`${title}沒有可匯入的生字。`);
      return { grade, lesson_number: lessonNumber, lesson_title: title, characters };
    });
  }
  throw new Error('找不到「課次、習寫字、認讀字」三個欄位。');
}

function newEntry(id: string, char: string, type: CharacterType, candidates: string[]) {
  return {
    id, char, type, words: [], sentence: '', verified: false,
    zhuyin: {
      ...parseReading(candidates.length === 1 ? candidates[0] : ''),
      is_polyphonic: candidates.length > 1,
      candidate_readings: candidates,
    },
  };
}

export async function importLessons(file: File, existing: Lesson[], grade = defaultGrade) {
  if (file.size > 8 * 1024 * 1024) throw new Error('請使用小於 8 MB 的檔案。');
  const extension = file.name.toLowerCase().split('.').pop();
  if (extension === 'csv') {
    const bytes = await file.arrayBuffer();
    let contents: string;
    try {
      contents = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      contents = new TextDecoder('big5').decode(bytes);
    }
    return makeLessons([csvRows(contents)], existing, grade);
  }
  if (!['doc', 'docx', 'xlsx'].includes(extension ?? '')) throw new Error('請選擇 DOC、DOCX、CSV 或 XLSX。');
  let bytes = await file.arrayBuffer();
  if (extension === 'doc') {
    const response = await fetch('/api/convert-doc', { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/msword' } });
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/vnd.openxmlformats')) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || 'DOC 需要本機教材服務。也可在 Word 將檔案另存成 DOCX 再匯入。');
    }
    bytes = await response.arrayBuffer();
  }
  let size = 0;
  const archive = unzipSync(new Uint8Array(bytes), { filter: entry => {
    const permitted = /^(?:word\/document\.xml|xl\/(?:sharedStrings\.xml|worksheets\/[^/]+\.xml))$/u.test(entry.name);
    if (permitted) size += entry.originalSize;
    if (size > 32 * 1024 * 1024) throw new Error('檔案展開後的表格內容過大。');
    return permitted;
  } });
  return makeLessons(extension === 'xlsx' ? worksheetTables(archive) : wordTables(archive), existing, grade);
}
