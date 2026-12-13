/**
 * PoE 2 Skills View Component
 * Exposes window.PoE2SkillsView = { render(containerEl, buildData, utils) }
 */
(function() {
    'use strict';

    let currentVariantIndex = 0;
    let showGemOrder = true; // toggled via Gem Order switch
    let activeSupportTooltip = null;

    function render(containerEl, buildData, utils) {
        if (!containerEl) return;
        const variants = buildData.variants || [];
        if (variants.length === 0) {
            containerEl.innerHTML = '<div class="p-6 text-center text-slate-400">No skill variants available.</div>';
            return;
        }
        if (currentVariantIndex >= variants.length) currentVariantIndex = 0;
        const variant = variants[currentVariantIndex];
        const skillsData = variant.skills || {};
        const rotationSummary = skillsData.rotation_summary || '';
        const gemOrder = skillsData.gem_order || { skills: [], supports: [] };
        const groups = skillsData.groups || [];

        const totalGemsCount = (gemOrder.skills || []).length + (gemOrder.supports || []).length;

        containerEl.innerHTML = `
            <div class="flex flex-col h-full bg-[#0b0d12] text-slate-200 select-none">
                <!-- Top Header Bar -->
                <div class="flex flex-wrap items-center justify-between px-4 py-3 bg-[#11151d] border-b border-[#232a38] gap-3">
                    <div class="flex items-center space-x-3">
                        <span class="text-sm font-bold tracking-wider text-slate-300 uppercase">SKILLS</span>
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

                    <!-- Gem Order Toggle Switch -->
                    <div class="flex items-center space-x-2 bg-[#0b0d12] px-3 py-1.5 rounded border border-[#232a38]">
                        <span class="text-xs text-slate-400 font-semibold">Gem Order</span>
                        <button id="gem-order-toggle" class="w-9 h-5 flex items-center bg-[#192030] rounded-full p-1 transition ${showGemOrder ? 'bg-[#1d74f5]' : 'bg-[#232a38]'}">
                            <div class="bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition ${showGemOrder ? 'translate-x-4' : 'translate-x-0'}"></div>
                        </button>
                    </div>
                </div>

                <!-- Two-Column Layout -->
                <div class="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto p-4 gap-4">
                    
                    <!-- Left Sidebar (Gem Order) -->
                    ${showGemOrder ? `
                        <div class="lg:col-span-4 bg-[#11151d] border border-[#232a38] rounded-lg p-3 flex flex-col space-y-3 h-fit">
                            <div class="flex items-center justify-between border-b border-[#232a38] pb-2">
                                <span class="text-xs font-bold uppercase tracking-wider text-slate-300">Gem Order</span>
                                <span class="text-[11px] font-semibold text-slate-400 bg-[#0b0d12] px-2 py-0.5 rounded border border-[#232a38]">${totalGemsCount} gems</span>
                            </div>

                            <div class="grid grid-cols-2 gap-2">
                                <!-- Skills / Spirit Column -->
                                <div class="flex flex-col space-y-1.5">
                                    <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">SKILLS/SPIRIT</span>
                                    <div class="flex flex-col space-y-1">
                                        ${(gemOrder.skills || []).map((gs, i) => `
                                            <div class="flex items-center space-x-1.5 bg-[#0b0d12] p-1.5 rounded border border-[#232a38] text-xs">
                                                <span class="text-[10px] font-bold text-slate-500 w-4">${i + 1}.</span>
                                                ${gs.icon_path ? `<img src="${utils.safeHttpUrl(utils.artUrl(gs.icon_path))}" class="w-6 h-6 object-contain rounded bg-[#192030] p-0.5" alt="">` : ''}
                                                <span class="text-slate-200 font-medium truncate">${utils.escapeHtml(gs.name)}</span>
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>

                                <!-- Supports Column -->
                                <div class="flex flex-col space-y-1.5">
                                    <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">SUPPORTS</span>
                                    <div class="flex flex-col space-y-1">
                                        ${(gemOrder.supports || []).map((sup, i) => `
                                            <div class="flex items-center space-x-1.5 bg-[#0b0d12] p-1.5 rounded border border-[#232a38] text-xs">
                                                <span class="text-[10px] font-bold text-slate-500 w-4">${i + 1}.</span>
                                                ${sup.icon_path ? `<img src="${utils.safeHttpUrl(utils.artUrl(sup.icon_path))}" class="w-6 h-6 object-contain rounded bg-[#192030] p-0.5" alt="">` : ''}
                                                <span class="text-slate-300 font-medium truncate">${utils.escapeHtml(sup.name)}</span>
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    <!-- Right Area: Skill Cards Grid -->
                    <div class="${showGemOrder ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                            ${groups.map(grp => renderSkillCard(grp, utils)).join('')}
                        </div>
                    </div>

                </div>

                <!-- Bottom Rotation Bar -->
                <div class="px-4 py-2.5 bg-[#11151d] border-t border-[#232a38] text-xs font-semibold text-slate-300 flex items-center justify-between">
                    <span class="tracking-wide">${utils.escapeHtml(rotationSummary)}</span>
                    <span class="text-[10px] text-slate-500 uppercase">PoE 2 Combat Rotation</span>
                </div>
            </div>
        `;

        attachEventListeners(containerEl, buildData, utils);
    }

    function renderSkillCard(grp, utils) {
        const attr = (grp.color || 'b').toLowerCase();
        let attrColorClass = 'text-sky-300';
        if (attr === 'g') attrColorClass = 'text-emerald-300';
        else if (attr === 'r') attrColorClass = 'text-rose-300';

        const supports = grp.supports || [];

        return `
            <div class="bg-[#11151d] border border-[#232a38] rounded-lg p-3.5 flex flex-col justify-between shadow-lg">
                <div>
                    <!-- Card Header -->
                    <div class="flex items-start justify-between pb-3 border-b border-[#232a38]">
                        <div class="flex items-center space-x-3">
                            ${grp.icon_path ? `<img src="${utils.safeHttpUrl(utils.artUrl(grp.icon_path))}" class="w-10 h-10 object-contain rounded-lg bg-[#0b0d12] border border-[#232a38] p-1" alt="">` : ''}
                            <div>
                                <div class="text-sm font-bold ${attrColorClass} flex items-center space-x-1.5">
                                    <span>${utils.escapeHtml(grp.name)}</span>
                                </div>
                                <div class="text-[11px] text-slate-400 font-medium">${utils.escapeHtml(grp.subtitle || 'Active Skill')}</div>
                            </div>
                        </div>
                        ${grp.wiki_url ? `
                            <a href="${utils.safeHttpUrl(grp.wiki_url)}" target="_blank" rel="noopener noreferrer" class="text-slate-500 hover:text-[#1d74f5] p-1 transition" title="View on poe2wiki.net">
                                <span class="text-xs font-bold">↗</span>
                            </a>
                        ` : ''}
                    </div>

                    <!-- Tree-branch connector list -->
                    <div class="flex flex-col space-y-1.5 pt-3 relative">
                        ${supports.map((sup, idx) => {
                            const isLast = idx === supports.length - 1;
                            const branchChar = isLast ? '└' : '├';
                            const supAttr = (sup.color || 'b').toLowerCase();
                            let supColor = 'text-sky-400';
                            let dotBg = 'bg-sky-400';
                            if (supAttr === 'g') { supColor = 'text-emerald-400'; dotBg = 'bg-emerald-400'; }
                            else if (supAttr === 'r') { supColor = 'text-rose-400'; dotBg = 'bg-rose-400'; }

                            return `
                                <div class="flex items-center space-x-2 pl-1 relative group/sup">
                                    <span class="text-slate-600 font-mono text-xs w-3 text-center">${branchChar}</span>
                                    <div class="flex items-center space-x-2 bg-[#0b0d12] px-2 py-1.5 rounded border border-[#232a38] flex-1 justify-between hover:border-[#303c54] transition">
                                        <div class="flex items-center space-x-2">
                                            ${sup.icon_path ? `<img src="${utils.safeHttpUrl(utils.artUrl(sup.icon_path))}" class="w-4 h-4 object-contain rounded" alt="">` : `<div class="w-2 h-2 rounded-full ${dotBg}"></div>`}
                                            <span class="text-xs font-medium ${supColor}">${utils.escapeHtml(sup.name)}</span>
                                        </div>
                                        <div class="flex items-center space-x-1.5">
                                            ${sup.note ? `
                                                <button class="support-info-btn text-[10px] bg-[#192030] text-slate-400 hover:text-white px-1.5 py-0.5 rounded" data-note="${utils.escapeHtml(sup.note)}" data-sup-name="${utils.escapeHtml(sup.name)}">ℹ</button>
                                            ` : ''}
                                            ${sup.wiki_url ? `
                                                <a href="${utils.safeHttpUrl(sup.wiki_url)}" target="_blank" rel="noopener noreferrer" class="text-[10px] text-slate-500 hover:text-[#1d74f5] px-1">↗</a>
                                            ` : ''}
                                        </div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    function showSupportTooltip(supName, note, x, y) {
        removeSupportTooltip();
        const tooltipEl = document.createElement('div');
        tooltipEl.className = 'fixed z-50 w-64 bg-[#0d1017] border border-[#303c54] rounded-lg shadow-xl p-3 text-xs text-slate-200 pointer-events-auto';
        tooltipEl.style.left = Math.min(window.innerWidth - 280, Math.max(20, x + 10)) + 'px';
        tooltipEl.style.top = Math.min(window.innerHeight - 150, Math.max(20, y + 10)) + 'px';

        tooltipEl.innerHTML = `
            <div class="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#232a38]">
                <span class="font-bold text-slate-200">${utilsEscapeHtml(supName)}</span>
                <button id="close-sup-tooltip" class="text-slate-400 hover:text-white px-1 bg-[#192030] rounded">✕</button>
            </div>
            <div class="text-slate-300 italic">${utilsEscapeHtml(note)}</div>
        `;

        document.body.appendChild(tooltipEl);
        activeSupportTooltip = tooltipEl;

        tooltipEl.querySelector('#close-sup-tooltip').addEventListener('click', (e) => {
            e.stopPropagation();
            removeSupportTooltip();
        });
    }

    function removeSupportTooltip() {
        if (activeSupportTooltip) {
            activeSupportTooltip.remove();
            activeSupportTooltip = null;
        }
    }

    function utilsEscapeHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function attachEventListeners(containerEl, buildData, utils) {
        containerEl.querySelectorAll('.variant-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentVariantIndex = parseInt(e.currentTarget.getAttribute('data-variant-idx'), 10);
                removeSupportTooltip();
                render(containerEl, buildData, utils);
            });
        });

        const toggleBtn = containerEl.querySelector('#gem-order-toggle');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                showGemOrder = !showGemOrder;
                removeSupportTooltip();
                render(containerEl, buildData, utils);
            });
        }

        containerEl.querySelectorAll('.support-info-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const note = btn.getAttribute('data-note');
                const supName = btn.getAttribute('data-sup-name');
                const rect = btn.getBoundingClientRect();
                showSupportTooltip(supName, note, rect.right, rect.top);
            });
        });

        if (!window.__POE2_SKILLS_LISTENER_BOUND__) {
            window.__POE2_SKILLS_LISTENER_BOUND__ = true;
            document.addEventListener('click', (e) => {
                if (activeSupportTooltip && !activeSupportTooltip.contains(e.target) && !e.target.closest('.support-info-btn')) {
                    removeSupportTooltip();
                }
            });
        }
    }

    window.PoE2SkillsView = { render };
})();
