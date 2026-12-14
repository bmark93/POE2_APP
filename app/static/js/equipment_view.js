/**
 * PoE 2 Equipment View Component
 * Exposes window.PoE2EquipmentView = { render(containerEl, buildData, utils) }
 */
(function() {
    'use strict';

    let currentVariantIndex = 0;
    let currentWeaponSet = 'I'; // 'I' or 'II'
    let activeSubTab = 'equipment'; // 'equipment' or 'stat_priority'
    let activeTooltip = null;

    function render(containerEl, buildData, utils) {
        if (!containerEl) return;
        const variants = buildData.variants || [];
        if (variants.length === 0) {
            containerEl.innerHTML = '<div class="p-6 text-center text-slate-400">No equipment variants available.</div>';
            return;
        }
        if (currentVariantIndex >= variants.length) currentVariantIndex = 0;
        const variant = variants[currentVariantIndex];
        const equipment = variant.equipment || {};
        const weaponSets = equipment.weapon_sets || {};
        const slots = equipment.slots || {};
        const statPriorities = equipment.stat_priorities || [];

        const currentSetData = weaponSets[currentWeaponSet] || weaponSets['I'] || {};

        containerEl.innerHTML = `
            <div class="flex flex-col h-full bg-[#0b0d12] text-slate-200 select-none">
                <!-- Top Header Bar -->
                <div class="flex flex-wrap items-center justify-between px-4 py-3 bg-[#11151d] border-b border-[#232a38] gap-3">
                    <div class="flex items-center space-x-3">
                        <span class="text-sm font-bold tracking-wider text-slate-300 uppercase">EQUIPMENT</span>
                        <span class="text-xs text-slate-500">|</span>
                        <div class="flex items-center space-x-1 bg-[#0b0d12] p-0.5 rounded border border-[#232a38]">
                            <span class="text-xs px-2 text-slate-400 font-medium">VARIANTS ${variants.length}</span>
                            ${variants.map((v, idx) => `
                                <button data-variant-idx="${idx}" class="variant-btn px-2.5 py-1 text-xs font-semibold rounded transition ${idx === currentVariantIndex ? 'bg-[#1d74f5] text-white shadow' : 'text-slate-400 hover:text-slate-200 hover:bg-[#1f293d]'}">
                                    ${utils.escapeHtml(v.label)}
                                </button>
                            `).join('')}
                        </div>
                    </div>
                    <!-- Sub-bar controls -->
                    <div class="flex items-center space-x-3">
                        <div class="flex items-center bg-[#0b0d12] rounded border border-[#232a38] p-0.5">
                            <span class="text-xs px-2 text-slate-400 font-semibold">SET ${currentWeaponSet === 'I' ? '1' : '2'}/2</span>
                            <button data-set="I" class="set-btn px-2 py-0.5 text-xs font-bold rounded ${currentWeaponSet === 'I' ? 'bg-[#1d74f5] text-white' : 'text-slate-400 hover:text-slate-200'}">Set 1</button>
                            <span class="text-slate-600 text-xs px-0.5">></span>
                            <button data-set="II" class="set-btn px-2 py-0.5 text-xs font-bold rounded ${currentWeaponSet === 'II' ? 'bg-[#1d74f5] text-white' : 'text-slate-400 hover:text-slate-200'}">Set 2</button>
                        </div>
                        <div class="flex items-center bg-[#0b0d12] rounded border border-[#232a38] p-0.5">
                            <button data-subtab="equipment" class="subtab-btn px-3 py-1 text-xs font-semibold rounded ${activeSubTab === 'equipment' ? 'bg-[#232a38] text-white' : 'text-slate-400 hover:text-slate-200'}">Equipment</button>
                            <button data-subtab="stat_priority" class="subtab-btn px-3 py-1 text-xs font-semibold rounded ${activeSubTab === 'stat_priority' ? 'bg-[#232a38] text-white' : 'text-slate-400 hover:text-slate-200'}">Stat Priority</button>
                        </div>
                    </div>
                </div>

                <!-- Main Content Area -->
                <div class="flex-1 p-4 overflow-y-auto relative flex justify-center items-center">
                    ${activeSubTab === 'equipment' ? renderEquipmentGrid(currentSetData, slots, utils) : renderStatPriorities(statPriorities, utils)}
                </div>
            </div>
        `;

        attachEventListeners(containerEl, buildData, utils);
    }

    function renderEquipmentGrid(currentSetData, slots, utils) {
        const mh = currentSetData.main_hand || null;
        const oh = currentSetData.off_hand || null;
        const helmet = slots.helmet || null;
        const bodyArmour = slots.body_armour || null;
        const amulet = slots.amulet || null;
        const ringLeft = slots.ring_left || null;
        const ringRight = slots.ring_right || null;
        const gloves = slots.gloves || null;
        const belt = slots.belt || null;
        const boots = slots.boots || null;
        const manaFlask = slots.mana_flask || null;
        const lifeFlask = slots.life_flask || null;
        const charm1 = slots.charm_1 || null;
        const charm2 = slots.charm_2 || null;
        const charm3 = slots.charm_3 || null;

        return `
            <div class="flex flex-col items-center max-w-4xl w-full space-y-4">
                <!-- 5 Column Equipment Grid -->
                <div class="grid grid-cols-1 sm:grid-cols-5 gap-3 w-full max-w-2xl">
                    
                    <!-- Col 1: Main Hand (Tall) -->
                    <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 relative min-h-[220px] justify-between">
                        <div class="flex items-center justify-between pb-1 border-b border-[#232a38]">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Main Hand</span>
                            <div class="flex space-x-1">
                                <button data-weapon-set="I" class="weapon-set-pill px-1.5 py-0.5 text-[9px] font-bold rounded ${currentWeaponSet === 'I' ? 'bg-[#1d74f5] text-white' : 'bg-[#192030] text-slate-400 hover:text-white'}">I</button>
                                <button data-weapon-set="II" class="weapon-set-pill px-1.5 py-0.5 text-[9px] font-bold rounded ${currentWeaponSet === 'II' ? 'bg-[#1d74f5] text-white' : 'bg-[#192030] text-slate-400 hover:text-white'}">II</button>
                            </div>
                        </div>
                        <div class="flex-1 flex items-center justify-center py-2">
                            ${renderItemSlotContent(mh, 'Main Hand', utils)}
                        </div>
                        <div class="text-center text-[10px] text-slate-400 truncate">${mh ? utils.escapeHtml(mh.name) : 'Empty'}</div>
                    </div>

                    <!-- Col 2: Left Ring + Gloves -->
                    <div class="flex flex-col space-y-3 justify-between">
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 flex-1 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Left Ring</span>
                            <div class="flex-1 flex items-center justify-center py-1">
                                ${renderItemSlotContent(ringLeft, 'Left Ring', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${ringLeft ? utils.escapeHtml(ringLeft.name) : 'Empty'}</div>
                        </div>
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 flex-1 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Gloves</span>
                            <div class="flex-1 flex items-center justify-center py-1">
                                ${renderItemSlotContent(gloves, 'Gloves', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${gloves ? utils.escapeHtml(gloves.name) : 'Empty'}</div>
                        </div>
                    </div>

                    <!-- Col 3: Helmet + Body Armour + Belt -->
                    <div class="flex flex-col space-y-3">
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center">Helmet</span>
                            <div class="flex items-center justify-center py-1">
                                ${renderItemSlotContent(helmet, 'Helmet', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${helmet ? utils.escapeHtml(helmet.name) : 'Empty'}</div>
                        </div>
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 flex-1 justify-between min-h-[110px]">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center">Body Armour</span>
                            <div class="flex-1 flex items-center justify-center py-1">
                                ${renderItemSlotContent(bodyArmour, 'Body Armour', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${bodyArmour ? utils.escapeHtml(bodyArmour.name) : 'Empty'}</div>
                        </div>
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center">Belt</span>
                            <div class="flex items-center justify-center py-1">
                                ${renderItemSlotContent(belt, 'Belt', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${belt ? utils.escapeHtml(belt.name) : 'Empty'}</div>
                        </div>
                    </div>

                    <!-- Col 4: Amulet + Right Ring + Boots -->
                    <div class="flex flex-col space-y-3 justify-between">
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 flex-1 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Amulet</span>
                            <div class="flex-1 flex items-center justify-center py-1">
                                ${renderItemSlotContent(amulet, 'Amulet', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${amulet ? utils.escapeHtml(amulet.name) : 'Empty'}</div>
                        </div>
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 flex-1 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Right Ring</span>
                            <div class="flex-1 flex items-center justify-center py-1">
                                ${renderItemSlotContent(ringRight, 'Right Ring', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${ringRight ? utils.escapeHtml(ringRight.name) : 'Empty'}</div>
                        </div>
                        <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 flex-1 justify-between">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Boots</span>
                            <div class="flex-1 flex items-center justify-center py-1">
                                ${renderItemSlotContent(boots, 'Boots', utils)}
                            </div>
                            <div class="text-center text-[10px] text-slate-400 truncate">${boots ? utils.escapeHtml(boots.name) : 'Empty'}</div>
                        </div>
                    </div>

                    <!-- Col 5: Off-Hand / Focus (Tall) -->
                    <div class="flex flex-col bg-[#11151d] border border-[#232a38] rounded-lg p-2 relative min-h-[220px] justify-between">
                        <div class="flex items-center justify-between pb-1 border-b border-[#232a38]">
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Off-Hand</span>
                            <div class="flex space-x-1">
                                <button data-weapon-set="I" class="weapon-set-pill px-1.5 py-0.5 text-[9px] font-bold rounded ${currentWeaponSet === 'I' ? 'bg-[#1d74f5] text-white' : 'bg-[#192030] text-slate-400 hover:text-white'}">I</button>
                                <button data-weapon-set="II" class="weapon-set-pill px-1.5 py-0.5 text-[9px] font-bold rounded ${currentWeaponSet === 'II' ? 'bg-[#1d74f5] text-white' : 'bg-[#192030] text-slate-400 hover:text-white'}">II</button>
                            </div>
                        </div>
                        <div class="flex-1 flex items-center justify-center py-2 relative">
                            ${oh ? renderItemSlotContent(oh, 'Off-Hand', utils) : `
                                <div class="absolute inset-0 flex items-center justify-center bg-[#0b0d12]/90 backdrop-blur-xs rounded border border-[#232a38]/50 z-10 p-2">
                                    <span class="text-[11px] font-bold text-amber-400/90 text-center leading-snug">2H Staff Equipped</span>
                                </div>
                            `}
                        </div>
                        <div class="text-center text-[10px] text-slate-400 truncate">${oh ? utils.escapeHtml(oh.name) : 'None'}</div>
                    </div>

                </div>

                <!-- Bottom Flask & Charm Row -->
                <div class="flex flex-wrap items-center justify-center gap-3 w-full max-w-2xl bg-[#11151d] border border-[#232a38] rounded-lg p-3">
                    <div class="flex flex-col items-center w-24 bg-[#0b0d12] border border-[#232a38] rounded p-2 gap-1.5">
                        <span class="text-[9px] font-bold text-slate-400 uppercase">Mana Flask</span>
                        <div class="h-24 flex items-center justify-center">
                            ${renderItemSlotContent(manaFlask, 'Mana Flask', utils)}
                        </div>
                        <span class="text-[9px] text-slate-400 truncate w-full text-center">${manaFlask ? utils.escapeHtml(manaFlask.name) : 'Empty'}</span>
                    </div>

                    <div class="flex items-center space-x-2">
                        <div class="flex flex-col items-center w-24 bg-[#0b0d12] border border-[#232a38] rounded p-2 gap-1.5">
                            <span class="text-[9px] font-bold text-slate-400 uppercase">Charm 1</span>
                            <div class="h-16 flex items-center justify-center">
                                ${renderItemSlotContent(charm1, 'Charm 1', utils)}
                            </div>
                            <span class="text-[9px] text-slate-400 truncate w-full text-center">${charm1 ? utils.escapeHtml(charm1.name) : 'Empty'}</span>
                        </div>
                        <div class="flex flex-col items-center w-24 bg-[#0b0d12] border border-[#232a38] rounded p-2 gap-1.5">
                            <span class="text-[9px] font-bold text-slate-400 uppercase">Charm 2</span>
                            <div class="h-16 flex items-center justify-center">
                                ${renderItemSlotContent(charm2, 'Charm 2', utils)}
                            </div>
                            <span class="text-[9px] text-slate-400 truncate w-full text-center">${charm2 ? utils.escapeHtml(charm2.name) : 'Empty'}</span>
                        </div>
                        <div class="flex flex-col items-center w-24 bg-[#0b0d12] border border-[#232a38] rounded p-2 gap-1.5">
                            <span class="text-[9px] font-bold text-slate-400 uppercase">Charm 3</span>
                            <div class="h-16 flex items-center justify-center">
                                ${renderItemSlotContent(charm3, 'Charm 3', utils)}
                            </div>
                            <span class="text-[9px] text-slate-400 truncate w-full text-center">${charm3 ? utils.escapeHtml(charm3.name) : 'Empty'}</span>
                        </div>
                    </div>

                    <div class="flex flex-col items-center w-24 bg-[#0b0d12] border border-[#232a38] rounded p-2 gap-1.5">
                        <span class="text-[9px] font-bold text-slate-400 uppercase">Life Flask</span>
                        <div class="h-24 flex items-center justify-center">
                            ${renderItemSlotContent(lifeFlask, 'Life Flask', utils)}
                        </div>
                        <span class="text-[9px] text-slate-400 truncate w-full text-center">${lifeFlask ? utils.escapeHtml(lifeFlask.name) : 'Empty'}</span>
                    </div>
                </div>
            </div>
        `;
    }

    function renderItemSlotContent(item, slotName, utils) {
        if (!item) {
            return `<div class="w-12 h-12 rounded bg-[#0b0d12] border border-[#232a38]/40 flex items-center justify-center text-[10px] text-slate-600">—</div>`;
        }
        const rarity = (item.rarity || 'normal').toLowerCase();
        let glowClass = 'border-[#232a38]';
        let bgGlow = '';
        if (rarity === 'unique') {
            glowClass = 'border-[#af6025] shadow-[0_0_10px_rgba(175,96,37,0.3)]';
            bgGlow = 'bg-[#af6025]/10';
        } else if (rarity === 'rare') {
            glowClass = 'border-[#c8a64b] shadow-[0_0_8px_rgba(200,166,75,0.25)]';
            bgGlow = 'bg-[#c8a64b]/10';
        } else if (rarity === 'magic') {
            glowClass = 'border-[#6b8afd] shadow-[0_0_8px_rgba(107,138,253,0.25)]';
            bgGlow = 'bg-[#6b8afd]/10';
        }

        const artSrc = item.art_path ? utils.artUrl(item.art_path) : '';
        const slotLower = String(slotName || '').toLowerCase();
        let sizeClass = 'w-16 h-16';
        if (slotLower.includes('main hand') || slotLower.includes('off-hand')) {
            sizeClass = 'w-28 h-48';
        } else if (slotLower.includes('body')) {
            sizeClass = 'w-28 h-36';
        } else if (slotLower.includes('helmet') || slotLower.includes('gloves') || slotLower.includes('boots')) {
            sizeClass = 'w-20 h-20';
        } else if (slotLower.includes('belt')) {
            sizeClass = 'w-24 h-12';
        } else if (slotLower.includes('flask')) {
            sizeClass = 'w-14 h-20';
        } else if (slotLower.includes('charm') || slotLower.includes('ring') || slotLower.includes('amulet')) {
            sizeClass = 'w-14 h-14';
        }

        return `
            <div class="item-slot-card cursor-pointer group relative ${sizeClass} rounded-md border ${glowClass} ${bgGlow} flex items-center justify-center p-1.5 transition hover:scale-105"
                 data-item-json='${utils.escapeHtml(JSON.stringify(item))}'
                 data-slot-name='${utils.escapeHtml(slotName)}'>
                ${artSrc ? `<img src="${utils.safeHttpUrl(artSrc)}" alt="${utils.escapeHtml(item.name)}" class="object-contain max-h-full max-w-full drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]">` : `<span class="text-xs text-slate-400">📦</span>`}
            </div>
        `;
    }

    function renderStatPriorities(statPriorities, utils) {
        if (!statPriorities || statPriorities.length === 0) {
            return `<div class="p-8 text-center text-slate-400">No stat priorities defined for this variant.</div>`;
        }
        return `
            <div class="max-w-3xl w-full grid grid-cols-1 md:grid-cols-2 gap-4">
                ${statPriorities.map(sp => `
                    <div class="bg-[#11151d] border border-[#232a38] rounded-lg p-4 flex flex-col space-y-2">
                        <div class="text-sm font-bold text-slate-200 border-b border-[#232a38] pb-1.5">${utils.escapeHtml(sp.slot)}</div>
                        <div class="flex flex-col space-y-1.5 pt-1">
                            ${(sp.priorities || []).map((p, idx) => `
                                <div class="flex items-center space-x-2 bg-[#0b0d12] px-3 py-1.5 rounded border border-[#232a38]">
                                    <span class="text-xs font-bold text-[#1d74f5]">#${idx + 1}</span>
                                    <span class="text-xs text-slate-300">${utils.escapeHtml(p)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    function showTooltip(item, slotName, x, y, utils) {
        removeTooltip();
        if (!item) return;

        const rarity = (item.rarity || 'normal').toLowerCase();
        let headerBg = 'bg-[#333333] text-slate-200';
        let rarityTitleColor = 'text-slate-200';
        if (rarity === 'unique') {
            headerBg = 'bg-[#af6025]/20 border-b border-[#af6025]';
            rarityTitleColor = 'text-[#e6955c]';
        } else if (rarity === 'rare') {
            headerBg = 'bg-[#c8a64b]/20 border-b border-[#c8a64b]';
            rarityTitleColor = 'text-[#e6c66d]';
        } else if (rarity === 'magic') {
            headerBg = 'bg-[#6b8afd]/20 border-b border-[#6b8afd]';
            rarityTitleColor = 'text-[#9ab2fd]';
        }

        const statsList = Array.isArray(item.stats)
            ? item.stats
            : (typeof item.stats === 'string' && item.stats.trim()
                ? item.stats.split(/,\s*|\n/).map(s => s.trim()).filter(Boolean)
                : []);
        const runesList = Array.isArray(item.runes)
            ? item.runes
            : (typeof item.runes === 'string' && item.runes.trim()
                ? item.runes.split(/,\s*|\n/).map(s => s.trim()).filter(Boolean)
                : []);
        if (item.note && statsList.length === 0) {
            statsList.push(item.note);
        }

        const tooltipEl = document.createElement('div');
        tooltipEl.className = 'fixed z-50 w-80 bg-[#0d1017] border border-[#303c54] rounded-lg shadow-2xl p-4 text-xs text-slate-200 pointer-events-auto';
        tooltipEl.style.left = Math.min(window.innerWidth - 340, Math.max(20, x + 15)) + 'px';
        tooltipEl.style.top = Math.min(window.innerHeight - 360, Math.max(20, y + 15)) + 'px';

        tooltipEl.innerHTML = `
            <div class="flex items-start justify-between pb-2 mb-2 ${headerBg}">
                <div>
                    <div class="text-[10px] font-bold text-slate-400 uppercase">${utils.escapeHtml(slotName)} — ${utils.escapeHtml(rarity)}</div>
                    <div class="text-sm font-bold ${rarityTitleColor}">${utils.escapeHtml(item.name)}</div>
                    <div class="text-xs italic text-slate-400">${utils.escapeHtml(item.base || '')}</div>
                </div>
                <button id="close-tooltip-btn" class="text-slate-400 hover:text-white px-1.5 py-0.5 bg-[#192030] rounded">✕</button>
            </div>

            ${item.req_level ? `<div class="text-slate-400 mb-2">Requires Level <span class="text-slate-200 font-bold">${item.req_level}</span></div>` : ''}

            <div class="space-y-1 my-2 border-t border-b border-[#232a38] py-2">
                ${statsList.map(st => `<div class="text-sky-300 font-medium">• ${utils.escapeHtml(st)}</div>`).join('')}
            </div>

            ${runesList.length > 0 ? `
                <div class="flex items-center space-x-1.5 my-2 bg-[#11151d] p-1.5 rounded border border-[#232a38]">
                    <span class="text-[10px] font-bold text-amber-400 uppercase">Runes:</span>
                    ${runesList.map(r => `<span class="px-2 py-0.5 bg-[#1d74f5]/20 text-blue-300 rounded text-[10px] font-semibold border border-[#1d74f5]/30">${utils.escapeHtml(r)}</span>`).join('')}
                </div>
            ` : ''}

            ${item.wiki_url ? `
                <div class="mt-3 pt-2 border-t border-[#232a38] flex justify-end">
                    <a href="${utils.safeHttpUrl(item.wiki_url)}" target="_blank" rel="noopener noreferrer" class="flex items-center space-x-1 text-xs text-[#1d74f5] hover:underline font-semibold">
                        <span>View on poe2wiki.net</span>
                        <span>↗</span>
                    </a>
                </div>
            ` : ''}
        `;

        document.body.appendChild(tooltipEl);
        activeTooltip = tooltipEl;

        tooltipEl.querySelector('#close-tooltip-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            removeTooltip();
        });
    }

    function removeTooltip() {
        if (activeTooltip) {
            activeTooltip.remove();
            activeTooltip = null;
        }
    }

    function attachEventListeners(containerEl, buildData, utils) {
        containerEl.querySelectorAll('.variant-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentVariantIndex = parseInt(e.currentTarget.getAttribute('data-variant-idx'), 10);
                removeTooltip();
                render(containerEl, buildData, utils);
            });
        });

        containerEl.querySelectorAll('.set-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentWeaponSet = e.currentTarget.getAttribute('data-set');
                removeTooltip();
                render(containerEl, buildData, utils);
            });
        });

        containerEl.querySelectorAll('.weapon-set-pill').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentWeaponSet = e.currentTarget.getAttribute('data-weapon-set');
                removeTooltip();
                render(containerEl, buildData, utils);
            });
        });

        containerEl.querySelectorAll('.subtab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                activeSubTab = e.currentTarget.getAttribute('data-subtab');
                removeTooltip();
                render(containerEl, buildData, utils);
            });
        });

        containerEl.querySelectorAll('.item-slot-card').forEach(card => {
            card.addEventListener('click', (e) => {
                e.stopPropagation();
                const itemJson = card.getAttribute('data-item-json');
                const slotName = card.getAttribute('data-slot-name');
                try {
                    const item = JSON.parse(itemJson);
                    const rect = card.getBoundingClientRect();
                    showTooltip(item, slotName, rect.right, rect.top, utils);
                } catch(err) {
                    console.error('Failed to parse item json', err);
                }
            });
        });

        if (!window.__POE2_EQUIPMENT_LISTENER_BOUND__) {
            window.__POE2_EQUIPMENT_LISTENER_BOUND__ = true;
            document.addEventListener('click', (e) => {
                if (activeTooltip && !activeTooltip.contains(e.target) && !e.target.closest('.item-slot-card')) {
                    removeTooltip();
                }
            });
        }
    }

    window.PoE2EquipmentView = { render };
})();