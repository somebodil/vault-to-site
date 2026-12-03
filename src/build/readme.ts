/**
 * The few lines that go into every site as `README.txt`, for the one who
 * gets the archive without having built it: how to open it, and how to put it
 * on the web. Written in Korean when Obsidian is set to Korean, else in
 * English. Nothing in it changes from build to build of the same vault.
 */
export function siteReadme(name: string, language: string, isLocked = false): string {
  const isKorean = language.toLowerCase().startsWith("ko");
  if (isLocked) {
    return (isKorean ? LOCKED_KO : LOCKED_EN).join("\n") + "\n";
  }
  const lines = isKorean
    ? [
        name,
        "",
        "이 폴더는 읽기 전용으로 만든 노트 웹사이트입니다. 읽는 것으로는 아무것도 바뀌지 않습니다.",
        "",
        "읽는 방법",
        "1. zip 압축 파일로 받았다면 먼저 전체를 풉니다. 압축 파일 안에서 index.html을 바로 열면 빈 화면이 나옵니다.",
        "2. index.html을 웹 브라우저로 엽니다. 서버도 인터넷 연결도 필요 없습니다.",
        "",
        "웹에 올리는 방법",
        "이 폴더의 모든 파일을 그대로, 파일을 그대로 내주는 곳에 올립니다: GitHub Pages, 정적 웹 호스팅을 켠 S3 버킷, Netlify, 또는 일반 웹 서버.",
        "사이트의 하위 폴더에 두어도 됩니다.",
        "사이트는 노트를 보이지 않는 프레임으로 읽습니다. 서버가 모든 페이지에 X-Frame-Options: DENY나 frame-ancestors 'none'을 보내면 노트가 열리지 않으니, 같은 출처의 프레임은 허용합니다 (SAMEORIGIN, 'self').",
        "올리면 주소를 아는 사람은 누구나 이 안의 모든 노트를 읽을 수 있습니다.",
        "",
        "들어 있는 것",
        "index.html   여는 페이지",
        "app/         사이트의 스크립트, 스타일시트, 수식의 글꼴, 그것들의 라이선스 (LICENSES.txt)",
        "data/        노트와 검색용 데이터",
        "assets/      노트가 쓰는 그림과 그 밖의 파일",
        "",
        "Obsidian vault에서 vault-to-site 플러그인으로 만들었습니다. 만든 시점의 노트를 보여 줍니다.",
      ]
    : [
        name,
        "",
        "This folder is a website of notes, made to be read. Reading it changes nothing in it.",
        "",
        "TO READ IT",
        "1. If it came as a zip archive, unpack all of it first. index.html opened from inside the archive shows an empty page.",
        "2. Open index.html with a web browser. It needs no server and no network.",
        "",
        "TO PUT IT ON THE WEB",
        "Upload everything in this folder, as it is, to a place that serves plain files: GitHub Pages, an S3 bucket with static website hosting, Netlify, or any web server.",
        "It also works in a folder below the top of a site.",
        "The site reads its notes through frames that are not seen. A server that sends X-Frame-Options: DENY or frame-ancestors 'none' with every page keeps the notes from opening: allow frames from the same origin (SAMEORIGIN, 'self').",
        "Then everyone who has the address can read every note in it.",
        "",
        "WHAT IS IN IT",
        "index.html   the page to open",
        "app/         the script, the style sheets and the fonts of the formulas of the site, and their licenses (LICENSES.txt)",
        "data/        the notes, and what the search looks through",
        "assets/      the pictures and other files that the notes use",
        "",
        "Built from an Obsidian vault with the plugin vault-to-site. It shows the notes as they were when it was built.",
      ];
  return lines.join("\n") + "\n";
}

/** For a locked site: it does not say the name of the vault */
const LOCKED_KO = [
  "이 폴더는 읽기 전용으로 만든 노트 웹사이트이고, 암호로 잠겨 있습니다. 읽는 것으로는 아무것도 바뀌지 않습니다.",
  "",
  "읽는 방법",
  "1. zip 압축 파일로 받았다면 먼저 전체를 풉니다. 압축 파일 안에서 index.html을 바로 열면 빈 화면이 나옵니다.",
  "2. index.html을 웹 브라우저로 열고 암호를 넣습니다. 서버도 인터넷 연결도 필요 없습니다.",
  "",
  "웹에 올리는 방법",
  "이 폴더의 모든 파일을 그대로, 파일을 그대로 내주는 곳에 올립니다: GitHub Pages, 정적 웹 호스팅을 켠 S3 버킷, Netlify, 또는 일반 웹 서버.",
  "사이트의 하위 폴더에 두어도 됩니다. 주소는 https여야 합니다: http로 연 페이지에는 브라우저가 잠금을 푸는 기능을 주지 않습니다.",
  "사이트는 노트를 보이지 않는 프레임으로 읽습니다. 서버가 모든 페이지에 X-Frame-Options: DENY나 frame-ancestors 'none'을 보내면 노트가 열리지 않으니, 같은 출처의 프레임은 허용합니다 (SAMEORIGIN, 'self').",
  "올려도 암호를 아는 사람만 노트를 읽을 수 있습니다. 파일은 누구나 받을 수 있으니, 암호가 짧으면 대입으로 찾아냅니다.",
  "",
  "들어 있는 것",
  "index.html   여는 페이지",
  "app/         사이트의 스크립트, 스타일시트, 수식의 글꼴, 그것들의 라이선스 (LICENSES.txt. 잠기지 않음: 노트의 내용이 없음)",
  "data/        잠긴 노트, 그림과 그 밖의 파일, 검색용 데이터",
  "",
  "잠기지 않는 것: 파일의 개수와 크기, 만든 시점. 노트의 이름과 내용, 폴더, 파일은 잠깁니다.",
  "",
  "Obsidian vault에서 vault-to-site 플러그인으로 만들었습니다. 만든 시점의 노트를 보여 줍니다.",
];

const LOCKED_EN = [
  "This folder is a website of notes, made to be read, and locked with a password. Reading it changes nothing in it.",
  "",
  "TO READ IT",
  "1. If it came as a zip archive, unpack all of it first. index.html opened from inside the archive shows an empty page.",
  "2. Open index.html with a web browser and give the password. It needs no server and no network.",
  "",
  "TO PUT IT ON THE WEB",
  "Upload everything in this folder, as it is, to a place that serves plain files: GitHub Pages, an S3 bucket with static website hosting, Netlify, or any web server.",
  "It also works in a folder below the top of a site. The address has to be one with https: a browser gives a page opened with http nothing to open the lock with.",
  "The site reads its notes through frames that are not seen. A server that sends X-Frame-Options: DENY or frame-ancestors 'none' with every page keeps the notes from opening: allow frames from the same origin (SAMEORIGIN, 'self').",
  "On the web too, only those who have the password can read the notes. Everyone can get the files, so a short password is found by trying.",
  "",
  "WHAT IS IN IT",
  "index.html   the page to open",
  "app/         the script, the style sheets and the fonts of the formulas of the site, and their licenses (LICENSES.txt; not locked: nothing of the notes is in them)",
  "data/        the notes, the pictures and other files, and what the search looks through, all locked",
  "",
  "Not locked: how many files there are, how large they are, and when the site was built. The names and the text of the notes, the folders and the files are locked.",
  "",
  "Built from an Obsidian vault with the plugin vault-to-site. It shows the notes as they were when it was built.",
];
