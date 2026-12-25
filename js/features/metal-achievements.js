// Preserve the individual pictograms from achievement_icons.php.
const metalAchievementIcon = (() => {
    const palettes = new Map();
    let serial = 0;

    function stops(tier) {
        if (!palettes.has(tier)) {
            const gradient = getComputedStyle(document.documentElement).getPropertyValue('--tier-' + tier);
            const colors = gradient.match(/#[a-f0-9]{6}/gi) || ['#9952bf', '#eedcff', '#b676ff', '#fff1ff', '#9150ce'];
            palettes.set(tier, colors.map((color, i) =>
                `<stop offset="${i / (colors.length - 1)}" stop-color="${color}"/>`).join(''));
        }
        return palettes.get(tier);
    }

    return (svg, tier) => {
        if (typeof svg !== 'string') return '';
        const disk = svg.match(/<circle cx="32" cy="32" r="29" fill="(#[\da-f]+)" stroke="(#[\da-f]+)"[^>]*\/>/i);
        if (!disk) return svg;
        const id = 'achMetal' + (++serial);
        const colors = stops(tier);
        const metal = `url(#${id})`;
        const rim = `<defs>
            <linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="20" y1="17" x2="44" y2="47">${colors}</linearGradient>
            <linearGradient id="${id}Edge" x2="85%" y2="100%">${colors}</linearGradient>
            <radialGradient id="${id}Core" cx="38%" cy="24%" r="80%">
                <stop stop-color="${disk[2]}" stop-opacity=".38"/>
                <stop offset="1" stop-color="#000" stop-opacity=".42"/>
            </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="31" fill="url(#${id}Edge)"/>
        <circle cx="32" cy="32" r="28" fill="${disk[1]}" stroke="#090913" stroke-width="2.8" stroke-dasharray=".9 2.24" stroke-opacity=".52"/>
        <circle cx="32" cy="32" r="25" fill="url(#${id}Core)" stroke="url(#${id}Edge)" stroke-width="2"/>
        <path d="M7 16Q17 1 36 2" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/>`;
        const [start, glyph] = svg.split(disk[0]);
        return start + rim + glyph.replaceAll(disk[2], metal);
    };
})();
