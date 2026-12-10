import { Fragment } from 'react';
import { formatReading, typeLabel, type StudyCharacter, type Zhuyin } from './model';

export type Mask = 'none' | 'char' | 'zhuyin';
export type CardSettings = { practice: boolean; inline: boolean; mask: Mask };

export function ZhuyinChar({ char, zhuyin, practice = false, mask = 'none' }: {
  char: string; zhuyin: Zhuyin; practice?: boolean; mask?: Mask;
}) {
  const reading = formatReading(zhuyin);
  const label = [mask !== 'char' ? char : '', mask !== 'zhuyin' ? reading : ''].filter(Boolean).join(' ');
  return (
    <span className="zhuyin-char" role="img" aria-label={label} data-tone={zhuyin.tone}>
      <span className={practice ? 'han practice' : 'han'} aria-hidden="true">
        <span>{mask === 'char' ? '？' : char}</span>
      </span>
      <span className="bopomofo" aria-hidden="true">
        {mask === 'zhuyin' ? <span>？</span> : zhuyin.symbols.map((symbol, index) => (
          <span className="phoneme" key={index}>
            {symbol}
            {index === 0 && zhuyin.tone === '˙' && <span className="tone neutral">˙</span>}
            {index === zhuyin.symbols.length - 1 && zhuyin.tone && zhuyin.tone !== '˙' &&
              <span className="tone angled">{zhuyin.tone}</span>}
          </span>
        ))}
      </span>
    </span>
  );
}

function Example({ text, entry, settings }: { text: string; entry: StudyCharacter; settings: CardSettings }) {
  if (!settings.inline || settings.mask !== 'none') {
    return settings.mask === 'char' ? text.replaceAll(entry.char, '□') : text;
  }
  return text.split(entry.char).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <ZhuyinChar char={entry.char} zhuyin={entry.zhuyin} />}
      {part}
    </Fragment>
  ));
}

export function CharacterCard({ entry, settings, onSpeak }: {
  entry: StudyCharacter; settings: CardSettings; onSpeak?: () => void;
}) {
  const sentenceParts = entry.sentence.split(/【([^【】]+)】/gu);
  return (
    <article className={`study-card ${entry.type}`}>
      <header className="card-top">
        <span className="kind">{typeLabel[entry.type]}</span>
        {entry.type === 'read' && <small>只要會認讀</small>}
        {onSpeak && <button className="sound" type="button" onClick={onSpeak} aria-label={`朗讀${settings.mask === 'none' ? entry.char : ''}的造詞與例句`}>朗讀</button>}
      </header>
      <div className="card-letter">
        <ZhuyinChar char={entry.char} zhuyin={entry.zhuyin} practice={settings.practice} mask={settings.mask} />
      </div>
      <dl className="examples">
        <div><dt>造詞</dt><dd>{entry.words.length ? entry.words.map((word, index) => (
          <Fragment key={word}>
            {index > 0 && <span className="word-divider">、</span>}
            <span className="example-word"><Example text={word} entry={entry} settings={settings} /></span>
          </Fragment>
        )) : '待補充'}</dd></div>
        <div><dt>造句</dt><dd>{entry.sentence ? sentenceParts.map((part, index) => index % 2 ?
          <strong className="example-word" key={index}><Example text={part} entry={entry} settings={settings} /></strong> :
          <Fragment key={index}><Example text={part} entry={entry} settings={settings} /></Fragment>
        ) : '待補充'}</dd></div>
      </dl>
    </article>
  );
}
