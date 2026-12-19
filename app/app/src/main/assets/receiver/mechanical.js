function mountMechanicalParts() {
    const panel = document.querySelector('.player-module');
    if (!panel || panel.querySelector('.bolt')) return;
    for (const corner of ['tl', 'tr', 'bl', 'br']) {
        const bolt = document.createElement('span');
        bolt.className = 'bolt ' + corner;
        bolt.setAttribute('aria-hidden', 'true');
        panel.append(bolt);
    }
    const knob = panel.querySelector('.knob');
    if (knob) {
        const bezel = document.createElement('div');
        bezel.className = 'dial-bezel';
        knob.replaceWith(bezel);
        bezel.append(knob);
    }
}
const hardwareRender = render;
render = function () { hardwareRender(); mountMechanicalParts(); };
mountMechanicalParts();
