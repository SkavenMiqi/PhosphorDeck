// Display only signals that correspond to an actual transport state.
function refreshHardware() {
    const moduleTitle = document.querySelector('.module-title');
    if (moduleTitle) moduleTitle.textContent = '黑钛  /  数字音频接收机';
    const live = Boolean(objectUrl);
    const status = document.querySelector('.bus .line');
    if (status) {
        status.replaceChildren();
        for (const [text, className] of [
            [live ? 'AUX' : 'DEMO', 'signal'],
            [playing ? 'PLAY' : 'PAUSE', playing ? 'running' : 'idle'],
            [repeat ? 'RPT' : '—', 'signal'],
        ]) {
            const span = document.createElement('span');
            span.textContent = text;
            span.className = className;
            status.append(span);
        }
    }
    if(typeof syncAlbumProgress==='function')syncAlbumProgress();
    const banner = document.querySelector('.online');
    if (banner) {
        banner.children[0].textContent = live ? 'AUX INPUT' : 'DISPLAY DEMO';
        banner.children[1].textContent = live ? '本地音频输入' : '导入音乐后显示真实频谱';
    }
    const source = document.querySelector('.source-row');
    if (source) {
        source.children[0].textContent = live ? 'AUX / 音频分析' : '频谱演示';
        source.children[1].textContent = `${shuffle ? 'RDM ON' : 'RDM OFF'}  ${repeat ? 'RPT ON' : 'RPT OFF'}`;
    }
    const number = document.querySelector('.small-digits');
    if (number && live) number.textContent = 'AUX / 本地文件';
    const presets = document.querySelectorAll('.preset .key');
    ['随机', '循环', '专辑目录', '曲目目录'].forEach((label, index) => {
        if (presets[index]) presets[index].textContent = label;
    });
    const inputButton = document.querySelector('.knobrow > div:last-child .key');
    if (inputButton) inputButton.textContent = 'AUX / 导入';
    const libraryCount = document.querySelector('.title small');
    if (libraryCount) libraryCount.textContent = page === 'albums' ? '6 张示例专辑' : '8 首示例曲目';
    document.querySelectorAll('.tracknum').forEach((number, index) => {
        number.style.color = index === track ? 'var(--orange)' : 'var(--cyan)';
    });
    updateKnob();
}
const originalRender = render;
render = function () { originalRender(); refreshHardware(); };
refreshHardware();
