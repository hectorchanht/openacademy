// UNIX Basics: twelve commands. `answers[0]` is the one shown; the others do the same job.
// test/learn.test.mjs runs every answer in a real shell and checks the page lists exactly these cards.
export const DECK = [
  { id: 'unix:pwd', answers: ['pwd'], en: ['Print the folder you are in', 'Print working directory.'], zh: ['顯示目前所在資料夾', 'pwd 即 print working directory。'] },
  { id: 'unix:ls-all', answers: ['ls -a', 'ls -A', 'ls --all'], en: ['List every file here, hidden ones too', 'Names that start with a dot are hidden; -a means all.'], zh: ['列出此處所有檔案，包括隱藏檔', '以點開頭之檔名會隱藏；-a 即 all。'] },
  { id: 'unix:cd-up', answers: ['cd ..', 'cd ../'], en: ['Go up one folder', 'Two dots always mean the folder above.'], zh: ['返回上一層資料夾', '兩點永遠代表上一層。'] },
  { id: 'unix:grep', answers: ['grep error app.log'], en: ['Show the lines of app.log that contain error', 'Pattern first, then the file.'], zh: ['顯示 app.log 內含 error 的行', '先寫字串，後寫檔案。'] },
  { id: 'unix:grep-count', answers: ['grep -c error app.log'], en: ['Count the lines of app.log that contain error', '-c counts lines instead of showing them.'], zh: ['計算 app.log 有多少行含 error', '-c 只計行數，不顯示內容。'] },
  { id: 'unix:grep-tree', answers: ['grep -rn TODO .', 'grep -nr TODO .', 'grep -r -n TODO .', 'grep -n -r TODO .', 'grep -Rn TODO .', 'grep -nR TODO .'], en: ['Find TODO in every file under this folder, with line numbers', '-r goes into folders, -n adds line numbers, and the dot is this folder.'], zh: ['在此資料夾所有檔案內搜尋 TODO，並顯示行號', '-r 深入各層資料夾，-n 顯示行號，點即此資料夾。'] },
  { id: 'unix:head', answers: ['head -n 5 app.log', 'head -5 app.log', 'head -n5 app.log'], en: ['Show the first 5 lines of app.log', 'tail does the same from the end.'], zh: ['顯示 app.log 首 5 行', 'tail 則由檔尾計起。'] },
  { id: 'unix:wc', answers: ['wc -l app.log', 'wc -l < app.log', 'wc -l <app.log'], en: ['Count the lines of app.log', 'wc is word count; -l counts lines.'], zh: ['計算 app.log 共有多少行', 'wc 即 word count；-l 只計行數。'] },
  { id: 'unix:pipe', answers: ['sort names.txt | uniq', 'sort names.txt|uniq', 'sort -u names.txt', 'cat names.txt | sort | uniq', 'cat names.txt | sort -u'], en: ['Sort names.txt and drop the repeats', 'The pipe | feeds one command into the next. uniq only sees repeats that sit together, so sort comes first.'], zh: ['將 names.txt 排序並去除重複', '管道 | 將前一指令之輸出交予下一指令。uniq 只識別相鄰重複，故須先 sort。'] },
  { id: 'unix:find', answers: ['find . -name "*.md"', 'find . -name \\*.md', 'find . -type f -name "*.md"', 'find . -name "*.md" -type f'], en: ['Find every .md file under this folder', 'Keep the quotes, or the shell expands the star before find sees it.'], zh: ['找出此資料夾下所有 .md 檔案', '引號不可省，否則 shell 會先行展開星號。'] },
  { id: 'unix:redirect', answers: ['ls > files.txt', 'ls >files.txt', 'ls>files.txt', 'ls -1 > files.txt'], en: ['Save the output of ls into files.txt', '> replaces the file; >> adds to its end.'], zh: ['將 ls 的輸出存入 files.txt', '> 會取代原檔；>> 則加於檔尾。'] },
  { id: 'unix:chmod', answers: ['chmod +x run.sh', 'chmod a+x run.sh', 'chmod u+x run.sh', 'chmod 755 run.sh', 'chmod 700 run.sh'], en: ['Let run.sh be run as a program', '+x adds the right to execute.'], zh: ['令 run.sh 可直接執行', '+x 即加入執行權限。'] },
];

/** The same command however it is spaced or quoted. Case stays: -r and -R, a.txt and A.txt are different things. */
export const tidy = (typed) => typed.replace(/[\u2018\u2019\u201c\u201d']/g, '"').replace(/^\s*\$\s+/, '').replace(/"([\w.-]+)"/g, '$1').replace(/(^|\s)\.\/(?=\w)/g, '$1').replace(/\s+/g, ' ').trim();
export const isRight = (card, typed) => card.answers.some((a) => tidy(a) === tidy(typed));
