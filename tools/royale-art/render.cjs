// Запуск из этой папки при установленном Google Chrome и Node.js.
// npm install --no-save --ignore-scripts three@0.170.0 playwright-core@1.56.1
// node render.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

async function render() {
    const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
    const output = path.resolve(__dirname, '../../assets/royale');
    fs.mkdirSync(output, {recursive:true});
    try {
        const page = await browser.newPage();
        page.on('pageerror', console.error);
        await page.route('http://render/**', route => {
            const file = new URL(route.request().url()).pathname.slice(1);
            if (file) return route.fulfill({path:path.join(__dirname, file)});
            return route.fulfill({contentType:'text/html', body:`
                <script type="importmap">{"imports":{
                    "three":"/node_modules/three/build/three.module.js",
                    "three/addons/":"/node_modules/three/examples/jsm/"
                }}</script>
                <script type="module" src="/make.js"></script>`});
        });
        await page.goto('http://render/');
        for (const name of ['atlas','arena']) {
            const data = await page.evaluate(key=>window[key](), name);
            const bytes = Buffer.from(data.split(',')[1], 'base64');
            fs.writeFileSync(path.join(output, name+'.webp'), bytes);
            console.log(name, bytes.length);
        }
    } finally {
        await browser.close();
    }
}
render().catch(error=>{console.error(error);process.exitCode=1;});
