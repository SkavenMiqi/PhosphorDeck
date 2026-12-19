// Hardware controls share the same state as the preview's transport.
document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.target.closest('input, textarea, button, select, [role="button"], [contenteditable], .talk-modal')) return;
    if (event.code === 'Space') { event.preventDefault(); toggle(); }
    if (event.code === 'ArrowRight') next(1);
    if (event.code === 'ArrowLeft') next(-1);
});
document.addEventListener('click', event => {
    if (event.target.closest('.knob')) updateKnob();
    requestAnimationFrame(updateKnob);
});
document.addEventListener('wheel', () => requestAnimationFrame(updateKnob), {passive:true});
function updateKnob() {
    const knob = document.querySelector('.knob');
    if (knob) {
        knob.style.transform = `rotate(${-135 + volume / 40 * 270}deg)`;
        knob.style.setProperty('--dial-angle',`${-135 + volume / 40 * 270}deg`);
        knob.title = typeof muted==='boolean'&&muted?'已静音，按下恢复音量 '+volume+' / 40':'音量 '+volume+' / 40，按下静音，拖动或滚轮调整';
    }
    const transport = document.querySelector('.controls .play');
    if (transport) transport.setAttribute('aria-label', playing ? '暂停播放' : '开始播放');
    document.querySelectorAll('.navigation .key').forEach(key =>
        key.setAttribute('aria-current', key.classList.contains('active') ? 'page' : 'false'));
}
updateKnob();
