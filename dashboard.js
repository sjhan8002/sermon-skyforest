/** Device-local Bible activity and home dashboard. No external writes. */
function dashboardRead(key) {
    try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value.filter(x => x && typeof x === 'object') : []; }
    catch (_) { return []; }
}
function dashboardWrite(key, items) {
    try { localStorage.setItem(key, JSON.stringify(items)); }
    catch (_) { if (typeof showToast === 'function') showToast('기기 저장 공간이 부족해 이력을 저장하지 못했습니다.', 'warning'); }
}
function dashboardVerseKey(book, chapter, verse, version) { return [version, book, chapter, verse].join(':'); }
function dashboardRecordReading(book, chapter, verse, version) {
    const item = { type: 'reading', book, chapter, verse, version, at: Date.now() };
    const items = dashboardRead('sermon_bible_activity').filter(x => !(x.type === 'reading' && x.book === book && x.chapter === chapter && x.version === version));
    dashboardWrite('sermon_bible_activity', [item, ...items].slice(0, 60));
}
function dashboardRecordSearch(query, version) {
    const value = query.trim();
    const items = dashboardRead('sermon_bible_activity').filter(x => !(x.type === 'search' && x.query === value && x.version === version));
    dashboardWrite('sermon_bible_activity', [{ type: 'search', query: value, version, at: Date.now() }, ...items].slice(0, 60));
}
function dashboardHasHighlight(book, chapter, verse, version) {
    const key = dashboardVerseKey(book, chapter, verse, version);
    return dashboardRead('sermon_verse_highlights').some(x => x.key === key);
}
function dashboardToggleHighlight(book, chapter, verse, version, text, selected) {
    const key = dashboardVerseKey(book, chapter, verse, version);
    const items = dashboardRead('sermon_verse_highlights').filter(x => x.key !== key);
    if (selected) items.unshift({ key, book, chapter, verse, version, text, at: Date.now() });
    dashboardWrite('sermon_verse_highlights', items.slice(0, 500));
}
function dashboardNode(tag, className, text) {
    const node = document.createElement(tag); node.className = className || ''; if (text !== undefined) node.textContent = text; return node;
}
function dashboardOpenVerse(item) {
    switchTab('bible'); readerVersion = item.version === 'KKJV' ? 'KKJV' : 'NKRV';
    document.querySelectorAll('#reader-version-toggle .rv-btn').forEach(b => b.classList.toggle('active', b.dataset.version === readerVersion));
    selectBibleChapter(Number(item.book), Number(item.chapter), item.verse ? Number(item.verse) : null);
    const data = readerVersion === 'NKRV' ? NKRV_DATA : KKJV_DATA;
    if (!data) {
        const loader = readerVersion === 'NKRV' ? loadNkrvData() : loadKkjvData();
        Promise.resolve(loader).then(() => {
            if (currentTab === 'bible' && bibleReaderState.bookId === Number(item.book) && bibleReaderState.chapter === Number(item.chapter)) selectBibleChapter(Number(item.book), Number(item.chapter), item.verse ? Number(item.verse) : null);
        });
    }
}
function dashboardReference(item) {
    const book = BIBLE_BOOK_INFO.find(x => x.id === Number(item.book));
    return `${book?.name || '성경'} ${item.chapter}장${item.verse ? ' ' + item.verse + '절' : ''}`;
}
function dashboardTime(at) {
    const date = new Date(Number(at)); return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}
function dashboardRenderList(id, items, empty, build) {
    const root = document.getElementById(id); if (!root) return; root.replaceChildren();
    if (!items.length) { root.append(dashboardNode('p', 'dashboard-empty', empty)); return; }
    items.forEach(item => root.append(build(item)));
}
function dashboardRow(title, detail, meta, action) {
    const row = dashboardNode('button', 'dashboard-entry'); row.type = 'button';
    const body = dashboardNode('span', 'dashboard-entry-body');
    body.append(dashboardNode('strong', '', title), dashboardNode('span', 'dashboard-entry-detail', detail));
    row.append(body, dashboardNode('span', 'dashboard-entry-meta', meta)); row.addEventListener('click', () => { dashboardCloseList(); action(); }); return row;
}
function renderActivityDashboard() {
    if (!document.getElementById('activity-dashboard')) return;
    dashboardCloseList();
    const notes = Object.entries(state.notes || {}).filter(([,n]) => n && typeof n === 'object').map(([id,n]) => ({ ...n, id })).sort((a,b) => (Number(b.timestamp)||0) - (Number(a.timestamp)||0));
    const activity = dashboardRead('sermon_bible_activity');
    const highlights = dashboardRead('sermon_verse_highlights');
    const stats = document.getElementById('dashboard-stats'); stats.replaceChildren();
    const now = new Date(); const month = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    [['전체 노트', notes.length, () => dashboardOpenList('dashboard-notes', '설교노트')], ['이번 달 노트', notes.filter(n => String(n.isoDate || '').startsWith(month)).length, () => switchTab('sermon')], ['성경 찾기 기록', activity.length, () => dashboardOpenList('dashboard-history', '성경 찾기 이력')], ['표시한 말씀', highlights.length, () => dashboardOpenList('dashboard-highlights', '형광펜 표시한 말씀')]].forEach(([label,count,action]) => {
        const card=dashboardNode('button','dashboard-stat'); card.type='button'; card.append(dashboardNode('span','',label),dashboardNode('strong','',String(count)));card.addEventListener('click',action);stats.append(card);
    });
    dashboardRenderList('dashboard-notes', notes, '아직 작성한 노트가 없어요. 새 노트에서 첫 은혜를 기록해보세요.', n => {
        const text = new DOMParser().parseFromString((Array.isArray(n.pages) ? n.pages : []).map(p => p?.content || '').join(' ') || n.content || '', 'text/html').body;
        const row = dashboardRow(n.title || '제목 없는 노트', (text.textContent || '').trim().slice(0,90) || '노트를 열어 이어서 작성하세요.', `${n.worshipType || '설교노트'} · ${n.isoDate || dashboardTime(n.timestamp)}`, () => loadNote(n.id)); row.dataset.at = String(n.isoDate ? new Date(n.isoDate + 'T12:00:00').getTime() : Number(n.timestamp)); return row;
    });
    dashboardRenderList('dashboard-history', activity, '성경을 검색하거나 구절을 열면 이곳에 기록됩니다.', item => dashboardRow(item.type === 'search' ? item.query : dashboardReference(item), item.type === 'search' ? '검색어 다시 찾기' : '말씀 이어 읽기', `${item.version === 'KKJV' ? '흠정역' : '개역개정'} · ${dashboardTime(item.at)}`, () => {
        if (item.type !== 'search') return dashboardOpenVerse(item);
        switchTab('search'); searchVersion = item.version === 'KKJV' ? 'KKJV' : 'NKRV';
        document.querySelectorAll('#search-version-toggle .rv-btn').forEach(b=>b.classList.toggle('active',b.dataset.version===searchVersion));
        document.getElementById('bible-search-input').value=item.query;
        const load = (searchVersion === 'NKRV' ? NKRV_DATA : KKJV_DATA) ? Promise.resolve() : (searchVersion === 'NKRV' ? loadNkrvData() : loadKkjvData());
        Promise.resolve(load).then(()=>{if(currentTab==='search') searchBible(item.query);});
    }));
    dashboardRenderList('dashboard-highlights', highlights, '성경 구절을 눌러 형광펜으로 표시해보세요. 표시한 말씀은 다시 열어도 유지됩니다.', item => {
        const row = dashboardRow(dashboardReference(item), item.text || '', `${item.version === 'KKJV' ? '흠정역' : '개역개정'} · ${dashboardTime(item.at)}`, () => dashboardOpenVerse(item)); row.classList.add('dashboard-highlight'); return row;
    });
    dashboardBuildSummary('dashboard-notes', '최근 설교', notes, n => n.isoDate ? new Date(n.isoDate + 'T12:00:00').getTime() : Number(n.timestamp), true);
    dashboardBuildSummary('dashboard-history', '성경 찾기 이력', activity, n => Number(n.at));
    dashboardBuildSummary('dashboard-highlights', '형광펜 표시한 말씀', highlights, n => Number(n.at));
    dashboardCombinedBibleGraph(activity, highlights);
    fitHomeVerse();
}
document.addEventListener('DOMContentLoaded', renderActivityDashboard);

function dashboardCloseList() {
    const dialog = document.getElementById('dashboard-list-dialog');
    if (!dialog) return;
    if (dialog._restoreList) { dialog._restoreList(); dialog._restoreList = null; }
    if (dialog.open) dialog.close();
}
function dashboardOpenList(id, title, since = 0) {
    dashboardCloseList();
    const list = document.getElementById(id); if (!list) return;
    let dialog = document.getElementById('dashboard-list-dialog');
    if (!dialog) {
        dialog = dashboardNode('dialog', 'dashboard-list-dialog'); dialog.id = 'dashboard-list-dialog';
        dialog.addEventListener('close', () => { if (!dialog.open && dialog._restoreList) { dialog._restoreList(); dialog._restoreList = null; } });
        dialog.addEventListener('click', e => { if (e.target === dialog) dashboardCloseList(); });
        document.body.append(dialog);
    }
    list.querySelectorAll('.dashboard-entry').forEach(row => { row.hidden = since > 0 && Number(row.dataset.at || 0) < since; });
    const placeholder = document.createComment('dashboard list location'); list.before(placeholder);
    dialog._restoreList = () => { if (placeholder.parentNode) placeholder.replaceWith(list); list.classList.remove('dashboard-dialog-list'); list.querySelectorAll('.dashboard-entry').forEach(row => { row.hidden = false; }); };
    const header = dashboardNode('header'); const heading = dashboardNode('h2','',title); heading.id='dashboard-list-title';
    const close = dashboardNode('button','','×'); close.type='button'; close.setAttribute('aria-label','목록 닫기'); close.addEventListener('click',dashboardCloseList);
    header.append(heading,close); dialog.replaceChildren(header,list); list.classList.add('dashboard-dialog-list');
    const entries = [...list.querySelectorAll('.dashboard-entry')];
    if (entries.length && entries.every(row => row.hidden)) dialog.append(dashboardNode('p', 'dashboard-empty', '해당 기간에 저장된 기록이 없습니다.'));
    dialog.setAttribute('aria-labelledby','dashboard-list-title'); dialog.showModal();
}
function dashboardBuildSummary(id, title, items, dateOf, recentOnly = false) {
    const list = document.getElementById(id), card = list?.closest('.dashboard-card'); if (!card) return;
    card.querySelector('.dashboard-count-summary')?.remove();
    card.querySelector('.dashboard-graph-detail')?.remove();
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate()-29); cutoff.setHours(0,0,0,0);
    const count = recentOnly ? items.filter(x => dateOf(x) >= cutoff.getTime()).length : items.length;
    const summary=dashboardNode('div','dashboard-count-summary');
    const button=dashboardNode('button','dashboard-count-button'); button.type='button';
    button.setAttribute('aria-label',`${title} ${count}건, 목록 보기`);
    button.append(dashboardNode('strong','',String(count)),dashboardNode('span','','건'),dashboardNode('small','',recentOnly ? '최근 30일' : '저장된 기록'));
    button.addEventListener('click',()=>dashboardOpenList(id,title,recentOnly ? cutoff.getTime() : 0));
    const graph=dashboardNode('div','dashboard-mini-chart');graph.setAttribute('role','img');
    const buckets=Array.from({length:7},(_,i)=>{const start=new Date();start.setDate(start.getDate()-6+i);start.setHours(0,0,0,0);const end=new Date(start);end.setDate(end.getDate()+1);return {label:`${start.getMonth()+1}/${start.getDate()}`,count:items.filter(x=>dateOf(x)>=start.getTime()&&dateOf(x)<end.getTime()).length};});
    const max=Math.max(1,...buckets.map(x=>x.count));
    graph.setAttribute('aria-label','최근 7일 기록: '+buckets.map(x=>`${x.label} ${x.count}건`).join(', '));
    buckets.forEach(x=>{const day=dashboardNode('span','dashboard-chart-day');const bar=dashboardNode('span','dashboard-chart-bar');bar.style.height=`${x.count ? Math.max(12,x.count/max*70) : 2}%`;day.title=`${x.label} ${x.count}건`;day.append(bar,dashboardNode('small','',x.label));graph.append(day);});
    const preview = dashboardNode('div', 'dashboard-graph-preview');
    const detail = dashboardNode('button', 'dashboard-graph-detail', '그래프 상세 ↗'); detail.type = 'button';
    detail.setAttribute('aria-label', title + ' 그래프 상세');
    detail.addEventListener('click', () => dashboardOpenGraph(title, items, dateOf));
    preview.append(graph); summary.append(button,preview);card.append(summary);
    const heading=card.querySelector('h2'); if(heading) heading.textContent=title;
    const link=card.querySelector('header button:not(.dashboard-graph-detail)'); if(link) {
        link.removeAttribute('onclick'); link.textContent='목록 보기 →'; link.onclick=()=>dashboardOpenList(id,title,recentOnly ? cutoff.getTime() : 0);
        let actions=card.querySelector('.dashboard-card-actions');
        if(!actions){actions=dashboardNode('div','dashboard-card-actions');link.before(actions);actions.append(link);}
        actions.prepend(detail);
    }
}
function fitHomeVerse() {
    const text=document.getElementById('home-verse'),card=text?.closest('.faith-verse-card');
    if (!text || !card || !card.clientWidth) return;
    const compact=matchMedia('(max-width:600px)').matches;
    let size=compact?15:19;
    text.style.fontSize=size+'px';
    const available=compact ? 88 : 150;
    while(size>10 && text.scrollHeight>available){size-=.5;text.style.fontSize=size+'px';}
    // Very long passages may grow the card rather than truncate the scripture.
    card.style.minHeight=text.scrollHeight>available ? (text.scrollHeight+12)+'px' : '';
}
document.addEventListener('DOMContentLoaded',()=>{
    const text=document.getElementById('home-verse');
    if(text) new MutationObserver(fitHomeVerse).observe(text,{childList:true,subtree:true,characterData:true});
    window.addEventListener('resize',fitHomeVerse);
    if(text) new ResizeObserver(fitHomeVerse).observe(text.parentElement);
    document.fonts?.ready.then(fitHomeVerse);
});

function dashboardGraphBuckets(items, dateOf, period, now = new Date()) {
    const dates = items.map(dateOf).filter(at => Number.isFinite(at) && at > 0);
    if (period === 'all') {
        const months = new Map();
        dates.forEach(at => {
            const date = new Date(at); if (Number.isNaN(date.getTime())) return;
            const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
            months.set(key, (months.get(key) || 0) + 1);
        });
        return [...months].sort(([a],[b])=>a.localeCompare(b)).map(([label,count])=>({label,count}));
    }
    const days = period === 'month' ? 30 : 7;
    return Array.from({length:days},(_,i)=>{
        const start=new Date(now); start.setDate(start.getDate()-days+1+i); start.setHours(0,0,0,0);
        const end=new Date(start);end.setDate(end.getDate()+1);
        return {label:`${start.getFullYear()}.${start.getMonth()+1}.${start.getDate()}`,count:dates.filter(at=>at>=start.getTime()&&at<end.getTime()).length};
    });
}
function dashboardOpenGraph(title, items, dateOf, series = null) {
    let dialog=document.getElementById('dashboard-graph-dialog');
    if(!dialog){dialog=dashboardNode('dialog','dashboard-graph-dialog');dialog.id='dashboard-graph-dialog';dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});document.body.append(dialog);}
    const now=new Date();let period='week';
    const header=dashboardNode('header'),heading=dashboardNode('h2','',title+' 그래프');heading.id='dashboard-graph-title';
    const close=dashboardNode('button','graph-close','×');close.type='button';close.setAttribute('aria-label','그래프 닫기');close.onclick=()=>dialog.close();header.append(heading,close);
    const controls=dashboardNode('div','graph-period-controls');controls.setAttribute('role','group');controls.setAttribute('aria-label','그래프 기간');
    const pickers=dashboardNode('div','graph-calendar-pickers');
    const monthLabel=dashboardNode('label','','월 선택 '),month=document.createElement('input');month.type='month';month.id='graph-month-input';month.value=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;monthLabel.append(month);
    const yearLabel=dashboardNode('label','','연도 선택 '),year=document.createElement('select');year.id='graph-year-select';
    const years=[now.getFullYear(),...items.map(dateOf).filter(at=>Number.isFinite(at)&&at>0).map(at=>new Date(at).getFullYear())];
    for(let value=Math.max(...years);value>=Math.min(...years);value--){const option=dashboardNode('option','',value+'년');option.value=String(value);year.append(option);}year.value=String(now.getFullYear());yearLabel.append(year);pickers.append(monthLabel,yearLabel);
    const total=dashboardNode('p','graph-total');total.setAttribute('aria-live','polite');const caption=dashboardNode('p','graph-range-caption');
    const scroll=dashboardNode('div','graph-detail-scroll'),plot=dashboardNode('div','graph-detail-bars');scroll.append(plot);
    const selection=dashboardNode('p','graph-selection');selection.setAttribute('aria-live','polite');
    const note=dashboardNode('p','graph-source-note','기기에 저장된 기록 기준입니다. 성경 이력은 최근 저장된 최대 60건, 형광펜은 현재 표시된 구절을 집계합니다.');
    const legend=dashboardNode('div','graph-multi-legend');legend.hidden=!series;
    if(series)series.forEach((s,i)=>{const item=dashboardNode('span','graph-series-'+i,'● '+s.label);legend.append(item);});
    const render=()=>{
        const buckets=dashboardCalendarBuckets(items,dateOf,period,month.value,Number(year.value));
        if(series){const values=series.map(s=>dashboardCalendarBuckets(s.items,dateOf,period,month.value,Number(year.value)));buckets.forEach((b,i)=>{b.seriesCounts=values.map(v=>v[i].count);});}
        controls.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===period)));
        monthLabel.hidden=period!=='month';yearLabel.hidden=period!=='year';pickers.hidden=period==='week';
        total.replaceChildren(dashboardNode('strong','',String(buckets.reduce((sum,x)=>sum+x.count,0))),document.createTextNode('건'));
        caption.textContent=period==='week'?'최근 7일 · 일별 기록':period==='month'?`${month.value.replace('-', '년 ')}월 · 일별 기록`:`${year.value}년 · 월별 기록`;
        selection.textContent=period==='week'?'막대를 누르면 해당 날짜의 건수를 볼 수 있습니다.':'점을 누르면 해당 날짜·기간의 건수를 볼 수 있습니다.';
        plot.classList.toggle('is-line-chart',period!=='week');plot.replaceChildren();scroll.scrollLeft=0;
        if(series){dashboardRenderMultiGraph(plot,buckets,series,selection,period);return;}
        if(period!=='week'){dashboardRenderLine(plot,buckets,selection,period);return;}
        const max=Math.max(1,...buckets.map(x=>x.count));
        buckets.forEach(x=>{const button=dashboardNode('button','graph-detail-column');button.type='button';button.setAttribute('aria-label',`${x.label} ${x.count}건`);const bar=dashboardNode('span','graph-detail-bar');bar.style.height=`${Math.max(2,x.count/max*135)}px`;button.append(dashboardNode('span','graph-bar-count',String(x.count)),bar,dashboardNode('span','graph-bar-label',x.shortLabel||x.label.split('.').slice(1).join('/')));button.onclick=()=>{plot.querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b===button));selection.textContent=`${x.label} · ${x.count}건`;};plot.append(button);});
    };
    [['week','주'],['month','달'],['year','연도별']].forEach(([value,label])=>{const button=dashboardNode('button','',label);button.type='button';button.dataset.period=value;button.onclick=()=>{period=value;render();};controls.append(button);});
    month.addEventListener('change',()=>{if(/^\d{4}-\d{2}$/.test(month.value))render();});year.addEventListener('change',render);
    dialog.replaceChildren(header,controls,pickers,legend,total,caption,scroll,selection,note);dialog.setAttribute('aria-labelledby','dashboard-graph-title');render();if(!dialog.open)dialog.showModal();
}

function dashboardCalendarBuckets(items,dateOf,period,monthValue,yearValue) {
    if(period==='week')return dashboardGraphBuckets(items,dateOf,'week');
    const dates=items.map(dateOf).filter(at=>Number.isFinite(at)&&at>0);
    const count=(start,end)=>dates.filter(at=>at>=start.getTime()&&at<end.getTime()).length;
    if(period==='year')return Array.from({length:12},(_,i)=>({label:`${yearValue}년 ${i+1}월`,shortLabel:`${i+1}월`,count:count(new Date(yearValue,i,1),new Date(yearValue,i+1,1))}));
    const [year,month]=monthValue.split('-').map(Number);const days=new Date(year,month,0).getDate();
    return Array.from({length:days},(_,i)=>({label:`${year}.${month}.${i+1}`,shortLabel:String(i+1),count:count(new Date(year,month-1,i+1),new Date(year,month-1,i+2))}));
}

// Keep every period readable in a single viewport, without horizontal scrolling.
function dashboardGraphDisplayBuckets(items, dateOf, period) {
    if(period !== 'all') return dashboardGraphBuckets(items,dateOf,period);
    const values=items.map(dateOf).filter(at=>Number.isFinite(at)&&at>0);
    if(!values.length) return [];
    const dateKey=date=>`${date.getFullYear()}.${date.getMonth()+1}.${date.getDate()}`;
    const counts=new Map();values.forEach(at=>{const key=dateKey(new Date(at));counts.set(key,(counts.get(key)||0)+1);});
    const first=new Date(Math.min(...values)),last=new Date(Math.max(Date.now(),...values));
    first.setHours(0,0,0,0);last.setHours(0,0,0,0);
    const result=[];
    for(const day=new Date(first);day<=last;day.setDate(day.getDate()+1)){
        const key=dateKey(day);result.push({label:key,shortLabel:`${day.getMonth()+1}/${day.getDate()}`,count:counts.get(key)||0});
    }
    return result;
}

function dashboardRenderLine(plot, buckets, selection, period, maximum) {
    const ns='http://www.w3.org/2000/svg';
    const svgNode=(tag,attributes)=>{const node=document.createElementNS(ns,tag);Object.entries(attributes).forEach(([key,value])=>node.setAttribute(key,String(value)));return node;};
    const svg=svgNode('svg',{viewBox:'0 0 360 210',preserveAspectRatio:'none',class:'graph-line-svg',role:'group','aria-label':'기간별 기록 라인그래프'});
    const dense=buckets.length>15;svg.classList.toggle('dense-line',dense);svg.classList.toggle('year-line',period==='year');
    const max=maximum || Math.max(1,...buckets.map(x=>x.count));
    [0,.5,1].forEach(level=>svg.append(svgNode('line',{x1:24,y1:176-level*140,x2:336,y2:176-level*140,class:'graph-line-guide'})));
    const points=buckets.map((item,i)=>({item,x:buckets.length===1?180:24+i*312/(buckets.length-1),y:176-item.count/max*140}));
    if(points.length>1){
        const path=points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ');
        svg.append(svgNode('path',{d:`${path} L${points.at(-1).x},176 L${points[0].x},176 Z`,class:'graph-line-area'}));
        svg.append(svgNode('path',{d:path,class:'graph-line-path','vector-effect':'non-scaling-stroke'}));
    }
    points.forEach(({item,x,y})=>{
        const dot=svgNode('circle',{cx:x,cy:y,r:5,class:'graph-line-dot'});
        const count=svgNode('text',{x,y:Math.max(18,y-14),'text-anchor':'middle',class:'graph-line-count'});count.textContent=item.count > 0 ? String(item.count) : '';
        const target=svgNode('circle',{cx:x,cy:y,r:17,class:'graph-line-target',tabindex:0,role:'button','aria-label':`${item.label} ${item.count}건`});
        const show=()=>{svg.querySelectorAll('.graph-line-dot').forEach(d=>d.classList.toggle('selected',d===dot));selection.textContent=`${item.label} · ${item.count}건`;};
        target.addEventListener('click',show);target.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}});
        svg.append(dot,count,target);
    });
    const labels=dashboardNode('div','graph-line-labels');labels.classList.toggle('dense-labels',dense);labels.classList.toggle('year-labels',period==='year');
    buckets.forEach((item,i)=>{const label=dashboardNode('span','',item.shortLabel||item.label.split('.').slice(1).join('/'));if(dense&&i!==0&&i!==buckets.length-1&&(i+1)%5!==0)label.dataset.minor='true';labels.append(label);});
    plot.append(svg,labels);
}

function dashboardCombinedBibleGraph(activity, highlights) {
    const card=document.querySelector('.dashboard-bible-activity');if(!card)return;
    card.querySelector('.dashboard-shared-graph')?.remove();
    card.querySelectorAll('.dashboard-graph-preview,.dashboard-graph-detail').forEach(node=>node.remove());
    const root=dashboardNode('section','dashboard-shared-graph');
    const header=dashboardNode('header');header.append(dashboardNode('h3','','성경 활동 그래프'));
    const detail=dashboardNode('button','dashboard-combined-graph-detail','그래프 상세 ↗');detail.type='button';detail.onclick=()=>dashboardOpenGraph('성경 찾기 · 형광펜', [...activity,...highlights], x=>Number(x.at), [{label:'성경 찾기',items:activity},{label:'형광펜',items:highlights}]);header.append(detail);
    const graph=dashboardNode('div','dashboard-mini-chart');graph.setAttribute('role','img');
    const buckets=Array.from({length:7},(_,i)=>{const start=new Date();start.setDate(start.getDate()-6+i);start.setHours(0,0,0,0);const end=new Date(start);end.setDate(end.getDate()+1);const count=rows=>rows.filter(x=>Number(x.at)>=start.getTime()&&Number(x.at)<end.getTime()).length;return {label:`${start.getMonth()+1}/${start.getDate()}`,reading:count(activity),mark:count(highlights)};});
    const max=Math.max(1,...buckets.flatMap(x=>[x.reading,x.mark]));
    graph.setAttribute('aria-label','최근 7일 성경 활동: '+buckets.map(x=>`${x.label} 찾기 ${x.reading}건, 형광펜 ${x.mark}건`).join(', '));
    buckets.forEach(x=>{const day=dashboardNode('span','dashboard-chart-day');const bar=dashboardNode('span','combined-chart-stack');bar.style.height='75%';const read=dashboardNode('span','combined-reading'),mark=dashboardNode('span','combined-highlight');read.style.height=`${x.reading/max*100}%`;mark.style.height=`${x.mark/max*100}%`;if(!x.reading)read.hidden=true;if(!x.mark)mark.hidden=true;bar.append(mark,read);day.title=`${x.label} 찾기 ${x.reading}건 · 형광펜 ${x.mark}건`;day.append(bar,dashboardNode('small','',x.label));graph.append(day);});
    const legend=dashboardNode('p','combined-chart-legend');legend.append(dashboardNode('span','legend-reading','● 성경 찾기'),dashboardNode('span','legend-highlight','● 형광펜'),dashboardNode('span','','최근 7일'));
    root.append(header,graph,legend);card.append(root);
}

function dashboardRenderMultiGraph(plot, buckets, series, selection, period) {
    const max=Math.max(1,...buckets.flatMap(b=>b.seriesCounts));
    const detail=b=>`${b.label} · ${series.map((s,i)=>`${s.label} ${b.seriesCounts[i]}건`).join(' / ')}`;
    if(period==='week') {
        buckets.forEach(b=>{
            const column=dashboardNode('button','graph-detail-column graph-multi-column');column.type='button';column.setAttribute('aria-label',detail(b));
            const bars=dashboardNode('span','graph-multi-bars');
            b.seriesCounts.forEach((count,i)=>{const pair=dashboardNode('span','graph-multi-pair');pair.append(dashboardNode('span','graph-bar-count',count?String(count):''));const bar=dashboardNode('span','graph-detail-bar graph-series-fill-'+i);bar.style.height=`${Math.max(1,count/max*130)}px`;pair.append(bar);bars.append(pair);});
            column.append(bars,dashboardNode('span','graph-bar-label',b.shortLabel||b.label.split('.').slice(1).join('/')));column.onclick=()=>{selection.textContent=detail(b);};plot.append(column);
        });
        return;
    }
    const ns='http://www.w3.org/2000/svg';
    const node=(tag,attrs)=>{const element=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([key,value])=>element.setAttribute(key,String(value)));return element;};
    const svg=node('svg',{viewBox:'0 0 360 210',preserveAspectRatio:'none',class:'graph-line-svg graph-multi-line'+(period==='year'?' year-line':' dense-line'),role:'group','aria-label':'성경 찾기와 형광펜 비교 라인그래프'});
    [0,.5,1].forEach(level=>svg.append(node('line',{x1:24,y1:176-level*140,x2:336,y2:176-level*140,class:'graph-line-guide'})));
    const positions=buckets.map((b,i)=>buckets.length===1?180:24+i*312/(buckets.length-1));
    series.forEach((s,index)=>{
        const points=buckets.map((b,i)=>({x:positions[i],y:176-b.seriesCounts[index]/max*140,b}));
        const path=node('path',{d:points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' '),class:'graph-line-path graph-series-stroke-'+index,'vector-effect':'non-scaling-stroke'});if(index)path.setAttribute('stroke-dasharray','5 3');svg.append(path);
        points.forEach(({x,y,b})=>{
            const dot=node('circle',{cx:x,cy:y,r:index?3.5:3,class:'graph-line-dot graph-series-stroke-'+index});
            const count=node('text',{x,y:Math.max(14,y-(index?24:12)),'text-anchor':'middle',class:'graph-line-count graph-series-'+index});count.textContent=b.seriesCounts[index]>0?String(b.seriesCounts[index]):'';
            const target=node('circle',{cx:x,cy:y,r:period==='month'?6:12,class:'graph-line-target',role:'button',tabindex:0,'aria-label':detail(b)});
            const show=()=>{selection.textContent=detail(b);};target.addEventListener('click',show);target.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}});svg.append(dot,count,target);
        });
    });
    const labels=dashboardNode('div','graph-line-labels'+(period==='month'?' dense-labels':' year-labels'));
    buckets.forEach((b,i)=>{const label=dashboardNode('span','',b.shortLabel||b.label.split('.').slice(1).join('/'));if(period==='month'&&i!==0&&i!==buckets.length-1&&(i+1)%5!==0)label.dataset.minor='true';labels.append(label);});
    plot.append(svg,labels);
}
