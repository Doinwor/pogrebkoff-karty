// Сборка ПОГРЕБКОФФ Карты в один файл pogrebkoff.html для загрузки на itch.io
// Запуск: node build_single.js
const fs = require("fs");
const path = require("path");

const root = __dirname;
let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
const data = fs.readFileSync(path.join(root, "js", "data.js"), "utf8");
const map = fs.readFileSync(path.join(root, "js", "map.js"), "utf8");

html = html.replace('<link rel="stylesheet" href="css/style.css" />', "<style>\n" + css + "\n</style>");
html = html.replace('<script src="js/data.js"></script>', "<script>\n" + data + "\n</script>");
html = html.replace('<script src="js/map.js"></script>', "<script>\n" + map + "\n</script>");

if (html.indexOf("</script>") === -1) {
  console.error("Ошибка: теги не заменены. Проверь index.html.");
  process.exit(1);
}

fs.writeFileSync(path.join(root, "pogrebkoff.html"), html);
console.log("Готово: pogrebkoff.html (" + (html.length / 1024).toFixed(0) + " КБ). Загрузи этот файл на itch.io.");