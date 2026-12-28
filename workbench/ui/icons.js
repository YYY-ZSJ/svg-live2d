const art={
 showcase:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M10 8l6 4-6 4Z',
 home:'M3 10 12 3l9 7v10H3ZM9 20v-7h6v7',
 tools:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 17h6 M17 14v6',
 skills:'M12 2 14.5 9.5 22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z M18.5 2v4 M16.5 4h4',
 library:'M3 5h18v14H3z M3 9h18 M3 15h18 M8 5 6 9 M14 5l-2 4 M20 5l-2 4',
 labs:'M8 3h8 M10 3v6l-6 10a1.5 1.5 0 0 0 1.5 2h13a1.5 1.5 0 0 0 1.5-2L14 9V3 M7 14h10',
 guide:'M3 5q4.5-2 9 1 4.5-3 9-1v15q-4.5-2-9 1-4.5-3-9-1ZM12 6v15',
 star:'m12 3 2.72 5.72L21 9.6l-4.53 4.46L17.55 21 12 17.75 6.45 21l1.08-6.94L3 9.6l6.28-.88Z',
 search:'M17 10.5A6.5 6.5 0 1 1 4 10.5a6.5 6.5 0 1 1 13 0M15.5 15.5 21 21',
 eye:'M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 arrow:'M4 12h16m-6-6 6 6-6 6',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 leave:'M14 4h6v6M20 4l-9 9M10 5H4v15h15v-6',
 plus:'M12 5v14M5 12h14',
 folder:'M3 19V5h6l2 2h9v3 M3 19l2-8h17l-2 8Z',
 play:'M7 4v16l13-8Z',
 pause:'M8 5v14M16 5v14',
 close:'m6 6 12 12M18 6 6 18',
 copy:'M9 8h12v13H9z M15 8V3H3v12h6',
 check:'m4 12 5 5L20 6',
 download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 editor:'M5 3H3v4M19 3h2v4M3 17v4h4M21 17v4h-4 M7 7h10v10H7z',
 wand:'m3 18 12-12 3 3L6 21z M11 10l3 3M6 3v5M3.5 5.5h5M19 13v6m-3-3h6',
 layers:'m2 8 10-5 10 5-10 5Z M2 12l10 5 10-5 M2 16l10 5 10-5',
 edit:'M4 20l4-1L21 6l-3-3L5 16z M15 6l3 3 M12 20h9',
 chevron:'m9 6 6 6-6 6',
 mic:'M8 6a4 4 0 1 1 8 0v5a4 4 0 0 1-8 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v3',
 screen:'M3 4h18v13H3ZM8 21h8M12 17v4',
 history:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l4 2',
 code:'m8 7-5 5 5 5 M16 7l5 5-5 5 M14 3l-4 18',
 disk:'M3 3h15l3 3v15H3zM7 3v6h9V3M8 21v-8h8v8',
};
function icon(id,size=18){
 return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${art[id]||art.tools}"/></svg>`;
}
function logo(){
 return '<img src="Desk/mark.svg" width="38" height="38" alt="">';
}
