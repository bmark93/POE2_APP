/**
 * PoE 2 Interactive Passive Skill Tree & Leveling Path Viewer
 * Exposes window.PoE2PassiveTree = { render(containerEl, buildData, utils) }
 */
window.PoE2PassiveTree = (function() {
    let cachedTree = null;
    const resolvedPlanCache = {};
    let resolvedPlan = null;
    let currentStepIndex = 0;
    
    // Canvas state
    let scale = 1;
    let offsetX = 0;
    let offsetY = 0;
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let hoveredNode = null;
    let searchQuery = "";
    let searchResults = [];
    let isFullscreen = false;
    let showSidebar = true;
    let canvasWidth = 0;
    let canvasHeight = 0;

    async function loadTreeData() {
        if (cachedTree) return cachedTree;
        if (window.__POE2_TREE_CACHE__) {
            cachedTree = window.__POE2_TREE_CACHE__;
            return cachedTree;
        }
        try {
            const res = await fetch('/api/tree/default');
            if (!res.ok) throw new Error('Failed to load tree');
            cachedTree = await res.json();
            window.__POE2_TREE_CACHE__ = cachedTree;
            return cachedTree;
        } catch (e) {
            console.error('Error loading tree:', e);
            return null;
        }
    }

    async function resolvePath(plan, slugKey) {
        const key = slugKey || 'default';
        if (resolvedPlanCache[key]) {
            resolvedPlan = resolvedPlanCache[key];
            return resolvedPlan;
        }
        try {
            const res = await fetch('/api/tree/resolve-path', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(plan)
            });
            if (!res.ok) throw new Error('Failed to resolve path');
            resolvedPlan = await res.json();
            resolvedPlanCache[key] = resolvedPlan;
            return resolvedPlan;
        } catch (e) {
            console.error('Error resolving path:', e);
            return plan;
        }
    }

    async function render(containerEl, buildData, utils) {
        containerEl.innerHTML = `
            <div class="poe2-tree-container flex flex-col h-full bg-[#07090e] text-slate-100 relative select-none overflow-hidden">
                <!-- Top Control Bar -->
                <div class="flex items-center justify-between px-4 py-2 bg-[#0d111a] border-b border-slate-800 shrink-0 z-20">
                    <div class="flex items-center space-x-3">
                        <span id="step-badge" class="px-2.5 py-1 bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded text-xs font-semibold uppercase tracking-wider">STEP 0/0</span>
                        <span id="milestone-title" class="text-sm font-medium text-slate-200">Loading Tree...</span>
                    </div>
                    
                    <div class="flex items-center space-x-4">
                        <button id="prev-step-btn" class="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition disabled:opacity-40" title="Previous Step">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
                        </button>
                        <div class="text-sm font-mono tracking-wide flex items-center space-x-2">
                            <span id="pts-allocated" class="text-white font-bold">0 pts</span>
                            <span class="text-slate-600">/</span>
                            <span id="asc-allocated" class="text-amber-400 font-bold">0 asc</span>
                        </div>
                        <button id="next-step-btn" class="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition disabled:opacity-40" title="Next Step">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
                        </button>
                    </div>

                    <div class="flex items-center space-x-3 relative">
                        <div class="relative">
                            <div class="flex items-center bg-slate-900 border border-slate-700 rounded px-2 py-1">
                                <span class="text-xs text-slate-400 mr-1">🔍</span>
                                <input id="node-search-input" type="text" placeholder="Search ~5,600 nodes..." class="bg-transparent text-xs text-slate-200 focus:outline-none w-36">
                            </div>
                            <div id="search-dropdown" class="absolute right-0 mt-1 w-64 max-h-60 overflow-y-auto bg-[#0d111a] border border-slate-700 rounded shadow-xl z-50 hidden"></div>
                        </div>

                        <div id="tree-icon-mode-group" class="flex items-center bg-slate-900 border border-slate-700 rounded p-0.5 text-xs" role="radiogroup" aria-label="Ikon megjelenítés">
                            <label data-mode="important" class="cursor-pointer px-2 py-0.5 rounded transition select-none text-slate-300">
                                <input type="radio" name="tree-icon-mode" value="important" class="sr-only">
                                <span>Csak fontosak</span>
                            </label>
                            <label data-mode="all" class="cursor-pointer px-2 py-0.5 rounded transition select-none text-slate-300">
                                <input type="radio" name="tree-icon-mode" value="all" class="sr-only">
                                <span>Összes ikon</span>
                            </label>
                        </div>

                        <button id="sidebar-toggle-btn" class="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs font-medium border border-slate-700 transition">
                            Leveling Path
                        </button>
                        <button id="fullscreen-toggle-btn" class="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition" title="Toggle Fullscreen">
                            ⛶
                        </button>
                    </div>
                </div>

                <!-- Main Content Area -->
                <div class="flex flex-1 relative overflow-hidden">
                    <!-- Left Sidebar: Leveling Path -->
                    <div id="sidebar-el" class="w-80 bg-[#0b0f17] border-r border-slate-800 flex flex-col z-10 transition-all duration-200">
                        <div class="p-3 border-b border-slate-800 flex items-center justify-between">
                            <span class="text-xs font-semibold text-slate-400 uppercase tracking-wider">Leveling Path</span>
                            <button id="empty-tree-btn" class="text-xs text-amber-400 hover:text-amber-300 font-medium transition">Empty Tree</button>
                        </div>
                        <div id="steps-list-el" class="flex-1 overflow-y-auto p-2 space-y-1"></div>
                    </div>

                    <!-- Canvas Area -->
                    <div id="canvas-container" class="flex-1 relative bg-[#07090e] overflow-hidden">
                        <canvas id="tree-canvas" class="w-full h-full block cursor-grab active:cursor-grabbing"></canvas>
                        
                        <!-- Floating Zoom Controls -->
                        <div class="absolute right-4 bottom-4 flex flex-col space-y-1 bg-[#0d111a]/90 backdrop-blur border border-slate-800 rounded p-1 shadow-lg z-10">
                            <button id="zoom-in-btn" class="w-8 h-8 flex items-center justify-center hover:bg-slate-800 text-slate-200 rounded text-lg font-bold transition">+</button>
                            <button id="zoom-out-btn" class="w-8 h-8 flex items-center justify-center hover:bg-slate-800 text-slate-200 rounded text-lg font-bold transition">-</button>
                            <button id="recenter-btn" class="w-8 h-8 flex items-center justify-center hover:bg-slate-800 text-slate-200 rounded text-sm transition" title="Recenter on Path">⌖</button>
                        </div>

                        <!-- Tooltip -->
                        <div id="node-tooltip" class="absolute pointer-events-none bg-[#0d111a]/95 border border-amber-500/40 rounded p-3 shadow-2xl max-w-xs z-30 hidden text-xs"></div>
                    </div>
                </div>
            </div>
        `;

        const tree = await loadTreeData();
        const plan = buildData && buildData.passive_tree_plan ? buildData.passive_tree_plan : { root_id: 54447, steps: [] };
        resolvedPlan = await resolvePath(plan, buildData && buildData.slug);

        if (!tree) {
            containerEl.querySelector('#milestone-title').textContent = 'Failed to load passive tree data.';
            return;
        }

        const canvas = containerEl.querySelector('#tree-canvas');
        const ctx = canvas.getContext('2d');
        const tooltip = containerEl.querySelector('#node-tooltip');

        // Initial framing: fit full Sorceress upper tree + allocated leveling path cleanly
        const rootNode = tree.nodes[String(plan.root_id)];
        function fitTreeToAllocated() {
            const steps = resolvedPlan && resolvedPlan.steps ? resolvedPlan.steps : [];
            const pts = [];
            if (rootNode) pts.push(rootNode);
            for (let i = 0; i < Math.max(currentStepIndex, Math.min(steps.length, 6)); i++) {
                const s = steps[i];
                if (s && s.added_nodes) {
                    s.added_nodes.forEach(nid => {
                        const n = tree.nodes[String(nid)];
                        if (n && !n.a) pts.push(n);
                    });
                }
            }
            if (pts.length >= 2 && canvasWidth > 0 && canvasHeight > 0) {
                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                pts.forEach(n => {
                    if (n.x < minX) minX = n.x;
                    if (n.x > maxX) maxX = n.x;
                    if (n.y < minY) minY = n.y;
                    if (n.y > maxY) maxY = n.y;
                });
                const spanX = Math.max(5500, (maxX - minX) * 1.55);
                const spanY = Math.max(4500, (maxY - minY) * 1.55);
                scale = Math.max(0.035, Math.min(0.11, Math.min(canvasWidth / spanX, canvasHeight / spanY)));
                const cx = (minX + maxX) / 2;
                const cy = (minY + maxY) / 2;
                offsetX = canvasWidth / 2 - cx * scale;
                offsetY = canvasHeight / 2 - cy * scale;
            } else if (rootNode) {
                scale = 0.065;
                offsetX = (canvasWidth || 900) / 2 - rootNode.x * scale;
                offsetY = (canvasHeight || 700) * 0.62 - rootNode.y * scale;
            }
        }
        if (rootNode) {
            scale = 0.065;
            offsetX = (canvas.clientWidth || 900) / 2 - rootNode.x * scale;
            offsetY = (canvas.clientHeight || 700) * 0.62 - rootNode.y * scale;
        }

        const ATTR_META = {
            int: { code: 'INT', letter: 'I', label: '+5 Intelligence', color: '#3b82f6', border: '#93c5fd', badge: 'bg-blue-500/20 text-blue-300 border-blue-400/50' },
            dex: { code: 'DEX', letter: 'D', label: '+5 Dexterity', color: '#22c55e', border: '#86efac', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50' },
            str: { code: 'STR', letter: 'S', label: '+5 Strength', color: '#ef4444', border: '#fca5a5', badge: 'bg-red-500/20 text-red-300 border-red-400/50' }
        };

        function resizeCanvas() {
            const rect = canvas.getBoundingClientRect();
            canvasWidth = rect.width;
            canvasHeight = rect.height;
            canvas.width = canvasWidth * window.devicePixelRatio;
            canvas.height = canvasHeight * window.devicePixelRatio;
            ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
            draw();
        }

        window.addEventListener('resize', resizeCanvas);
        resizeCanvas();

        // Bind UI Events
        const prevBtn = containerEl.querySelector('#prev-step-btn');
        const nextBtn = containerEl.querySelector('#next-step-btn');
        const emptyBtn = containerEl.querySelector('#empty-tree-btn');
        const sidebarToggle = containerEl.querySelector('#sidebar-toggle-btn');
        const fullscreenToggle = containerEl.querySelector('#fullscreen-toggle-btn');
        const searchInput = containerEl.querySelector('#node-search-input');
        const searchDropdown = containerEl.querySelector('#search-dropdown');
        const iconModeGroup = containerEl.querySelector('#tree-icon-mode-group');

        if (iconModeGroup) {
            const syncIconModeUi = (mode) => {
                iconModeGroup.querySelectorAll('label[data-mode]').forEach((lbl) => {
                    const m = lbl.getAttribute('data-mode');
                    const input = lbl.querySelector('input[type="radio"]');
                    const active = m === mode;
                    if (input) input.checked = active;
                    lbl.classList.toggle('bg-amber-500/20', active);
                    lbl.classList.toggle('text-amber-300', active);
                    lbl.classList.toggle('font-semibold', active);
                    lbl.classList.toggle('text-slate-400', !active);
                });
            };
            const initialMode = window.PoE2TreeIcons && typeof window.PoE2TreeIcons.getIconMode === 'function'
                ? window.PoE2TreeIcons.getIconMode()
                : 'important';
            syncIconModeUi(initialMode);
            iconModeGroup.addEventListener('change', (e) => {
                const target = e.target;
                if (!target || target.name !== 'tree-icon-mode') return;
                const mode = window.PoE2TreeIcons && typeof window.PoE2TreeIcons.setIconMode === 'function'
                    ? window.PoE2TreeIcons.setIconMode(target.value)
                    : target.value;
                syncIconModeUi(mode);
                draw();
            });
        }

        prevBtn.addEventListener('click', () => {
            if (currentStepIndex > 0) {
                currentStepIndex--;
                updateState();
            }
        });

        nextBtn.addEventListener('click', () => {
            if (resolvedPlan && resolvedPlan.steps && currentStepIndex < resolvedPlan.steps.length) {
                currentStepIndex++;
                updateState();
            }
        });

        emptyBtn.addEventListener('click', () => {
            currentStepIndex = 0;
            updateState();
        });

        sidebarToggle.addEventListener('click', () => {
            showSidebar = !showSidebar;
            const sidebar = containerEl.querySelector('#sidebar-el');
            sidebar.style.display = showSidebar ? 'flex' : 'none';
            setTimeout(resizeCanvas, 50);
        });

        fullscreenToggle.addEventListener('click', () => {
            isFullscreen = !isFullscreen;
            const rootContainer = containerEl.querySelector('.poe2-tree-container');
            if (isFullscreen) {
                rootContainer.classList.add('fixed', 'inset-0', 'z-50', 'h-screen');
            } else {
                rootContainer.classList.remove('fixed', 'inset-0', 'z-50', 'h-screen');
            }
            setTimeout(resizeCanvas, 50);
        });

        // Search functionality
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value.trim().toLowerCase();
            if (searchQuery.length < 2) {
                searchDropdown.classList.add('hidden');
                return;
            }
            searchResults = [];
            for (const [nid, node] of Object.entries(tree.nodes)) {
                if (node.name && node.name.toLowerCase().includes(searchQuery)) {
                    searchResults.push(node);
                    if (searchResults.length >= 25) break;
                }
            }
            if (searchResults.length > 0) {
                searchDropdown.innerHTML = searchResults.map(n => `
                    <div class="search-item px-3 py-1.5 hover:bg-slate-800 cursor-pointer text-xs flex items-center justify-between" data-nid="${n.id}">
                        <span class="text-slate-200 font-medium">${utils.escapeHtml(n.name)}</span>
                        <span class="text-[10px] text-slate-500">${n.k ? 'Keystone' : n.n ? 'Notable' : 'Passive'}</span>
                    </div>
                `).join('');
                searchDropdown.classList.remove('hidden');
                
                searchDropdown.querySelectorAll('.search-item').forEach(item => {
                    item.addEventListener('click', () => {
                        const nid = item.getAttribute('data-nid');
                        const targetNode = tree.nodes[nid];
                        if (targetNode) {
                            scale = 1.2;
                            offsetX = canvasWidth / 2 - targetNode.x * scale;
                            offsetY = canvasHeight / 2 - targetNode.y * scale;
                            draw();
                        }
                        searchDropdown.classList.add('hidden');
                        searchInput.value = targetNode.name;
                    });
                });
            } else {
                searchDropdown.innerHTML = `<div class="px-3 py-2 text-xs text-slate-500">No nodes found</div>`;
                searchDropdown.classList.remove('hidden');
            }
        });

        document.addEventListener('click', (e) => {
            if (!searchInput.contains(e.target) && !searchDropdown.contains(e.target)) {
                searchDropdown.classList.add('hidden');
            }
        });

        // Canvas Zoom / Pan
        containerEl.querySelector('#zoom-in-btn').addEventListener('click', () => {
            scale = Math.min(1.2, scale * 1.25);
            draw();
        });
        containerEl.querySelector('#zoom-out-btn').addEventListener('click', () => {
            scale = Math.max(0.025, scale / 1.25);
            draw();
        });
        containerEl.querySelector('#recenter-btn').addEventListener('click', () => {
            fitTreeToAllocated();
            draw();
        });

        canvas.addEventListener('mousedown', (e) => {
            isDragging = true;
            startX = e.clientX - offsetX;
            startY = e.clientY - offsetY;
        });

        function isAttributeNode(node) {
            if (!node) return false;
            if (node.name === 'Attribute') return true;
            return Array.isArray(node.stats) && node.stats.some(s => String(s).toLowerCase().includes('display passive attribute text'));
        }

        function getDefaultAttrKey() {
            const cls = String(buildData.character_class || plan.class_name || '').toLowerCase();
            if (cls.includes('ranger') || cls.includes('huntress')) return 'dex';
            if (cls.includes('warrior') || cls.includes('mercenary')) return 'str';
            return 'int';
        }

        function getNodeAttrKey(node) {
            const overrides = plan.attribute_choices || {};
            const key = overrides[String(node.id)];
            if (key && ATTR_META[key.toLowerCase()]) return key.toLowerCase();
            return getDefaultAttrKey();
        }

        function formatNodeStats(node) {
            if (isAttributeNode(node)) {
                const recKey = getNodeAttrKey(node);
                const rec = ATTR_META[recKey];
                const pills = ['str', 'dex', 'int'].map(k => {
                    const m = ATTR_META[k];
                    const active = k === recKey ? 'ring-1 ring-amber-400 font-bold' : 'opacity-60';
                    return `<span class="inline-block px-1.5 py-0.5 rounded border text-[10px] ${m.badge} ${active}">${m.code} +5</span>`;
                }).join(' ');
                return `
                    <div class="space-y-1.5 border-t border-slate-800 pt-1.5">
                        <div class="flex items-center gap-1.5">${pills}</div>
                        <div class="text-[11px] text-amber-300 font-medium">Ajánlott: ${utils.escapeHtml(rec.label)} (${rec.code})</div>
                        <div class="text-[10px] text-slate-400">Választható Attribute node (+5 STR / +5 DEX / +5 INT — ha support gemhez kell, válassz STR/DEX-et)</div>
                    </div>
                `;
            }
            const cleanStats = (node.stats || []).filter(s => !String(s).toLowerCase().startsWith('dummy display '));
            if (cleanStats.length === 0) return '';
            return `<div class="space-y-0.5 text-slate-200 border-t border-slate-800 pt-1">${cleanStats.map(s => `<div>${utils.escapeHtml(s)}</div>`).join('')}</div>`;
        }

        window.addEventListener('mousemove', (e) => {
            if (isDragging) {
                offsetX = e.clientX - startX;
                offsetY = e.clientY - startY;
                draw();
            } else {
                // Hover detection
                const rect = canvas.getBoundingClientRect();
                const mouseX = e.clientX - rect.left;
                const mouseY = e.clientY - rect.top;
                
                let found = null;
                for (const [nid, node] of Object.entries(tree.nodes)) {
                    const screenX = node.x * scale + offsetX;
                    const screenY = node.y * scale + offsetY;
                    const radius = (node.k ? 12 : node.n ? 9 : 5) * Math.max(0.8, scale);
                    const dist = Math.hypot(mouseX - screenX, mouseY - screenY);
                    if (dist <= Math.max(radius, 6)) {
                        found = node;
                        break;
                    }
                }

                if (found !== hoveredNode) {
                    hoveredNode = found;
                    draw();
                    if (hoveredNode) {
                        const isAttr = isAttributeNode(hoveredNode);
                        const recMeta = isAttr ? ATTR_META[getNodeAttrKey(hoveredNode)] : null;
                        const titleText = isAttr ? `Attribute (${recMeta.label})` : hoveredNode.name;
                        const subText = isAttr
                            ? 'Travel Attribute Passive (STR / DEX / INT)'
                            : (hoveredNode.k ? 'Keystone' : hoveredNode.n ? 'Notable' : hoveredNode.a ? 'Ascendancy' : 'Minor Passive');
                        tooltip.innerHTML = `
                            <div class="font-bold text-amber-400 text-sm mb-0.5">${utils.escapeHtml(titleText)}</div>
                            <div class="text-[10px] text-slate-400 mb-1">${utils.escapeHtml(subText)}</div>
                            ${formatNodeStats(hoveredNode)}
                        `;
                        tooltip.style.left = `${Math.min(mouseX + 15, Math.max(10, canvasWidth - 260))}px`;
                        tooltip.style.top = `${Math.min(mouseY + 15, Math.max(10, canvasHeight - 150))}px`;
                        tooltip.classList.remove('hidden');
                    } else {
                        tooltip.classList.add('hidden');
                    }
                }
            }
        });

        window.addEventListener('mouseup', () => {
            isDragging = false;
        });

        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
            const newScale = Math.max(0.025, Math.min(1.2, scale * zoomFactor));
            
            const rect = canvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;

            offsetX = mouseX - (mouseX - offsetX) * (newScale / scale);
            offsetY = mouseY - (mouseY - offsetY) * (newScale / scale);
            scale = newScale;
            draw();
        }, { passive: false });

        // Redraw immediately when the app toggles Light/Dark theme
        window.addEventListener('poe2:theme-change', () => draw());

        currentStepIndex = (resolvedPlan && resolvedPlan.steps) ? resolvedPlan.steps.length : 0;
        fitTreeToAllocated();
        updateState();

        function updateState() {
            const steps = resolvedPlan && resolvedPlan.steps ? resolvedPlan.steps : [];
            const totalSteps = steps.length;
            
            // Update badge & title
            const stepBadge = containerEl.querySelector('#step-badge');
            const milestoneTitle = containerEl.querySelector('#milestone-title');
            
            if (currentStepIndex === 0) {
                stepBadge.textContent = `STEP 0/${totalSteps}`;
                milestoneTitle.textContent = `Base Tree Root (${buildData.character_class || plan.class_name || 'Sorceress'})`;
            } else {
                const step = steps[currentStepIndex - 1];
                stepBadge.textContent = `STEP ${currentStepIndex}/${totalSteps}`;
                milestoneTitle.textContent = step.name || `Step ${currentStepIndex}`;
            }

            // Calculate allocated points up to current step
            let totalPts = 0;
            let ascPts = 0;
            for (let i = 0; i < currentStepIndex; i++) {
                const s = steps[i];
                if (s.is_ascendancy) ascPts += s.points_added || 2;
                else totalPts += s.points_added || 0;
            }

            containerEl.querySelector('#pts-allocated').textContent = `${totalPts} pts`;
            containerEl.querySelector('#asc-allocated').textContent = `${ascPts} asc`;

            prevBtn.disabled = currentStepIndex === 0;
            nextBtn.disabled = currentStepIndex >= totalSteps;

            // Render Sidebar Steps List
            const listEl = containerEl.querySelector('#steps-list-el');
            listEl.innerHTML = steps.map((s, idx) => {
                const stepNum = idx + 1;
                const isActive = stepNum === currentStepIndex;
                const artUrl = utils.artUrl(s.icon_path);
                return `
                    <div class="step-item flex items-center space-x-2.5 p-2 rounded cursor-pointer transition ${isActive ? 'bg-amber-500/10 border-l-4 border-amber-400' : 'hover:bg-slate-900/60 border-l-4 border-transparent'}" data-step="${stepNum}">
                        <span class="w-4 text-right text-[11px] font-mono text-slate-500 shrink-0">${stepNum}</span>
                        <img src="${utils.safeHttpUrl(artUrl)}" class="w-8 h-8 rounded-full bg-slate-800 object-cover shrink-0 border border-slate-700" alt="${utils.escapeHtml(s.name)}">
                        <div class="flex-1 min-w-0">
                            <div class="text-xs font-semibold text-slate-200 truncate">${utils.escapeHtml(s.name)}</div>
                            <div class="text-[10px] text-slate-400 flex items-center justify-between">
                                <span>${s.is_ascendancy ? '2 points, ascendancy' : `${s.points_added || 0} points, ${s.total_points || 0} total`}</span>
                                <span class="text-amber-500/80 font-mono">${utils.escapeHtml(s.level_hint || '')}</span>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            listEl.querySelectorAll('.step-item').forEach(item => {
                item.addEventListener('click', () => {
                    currentStepIndex = parseInt(item.getAttribute('data-step'), 10);
                    fitTreeToAllocated();
                    updateState();
                });
            });

            draw();
        }

        function draw() {
            if (!tree || !ctx) return;
            const isLight = document.documentElement.classList.contains('light');

            ctx.clearRect(0, 0, canvasWidth, canvasHeight);
            if (isLight) {
                ctx.fillStyle = '#efe8da';
                ctx.fillRect(0, 0, canvasWidth, canvasHeight);
            }

            // Collect allocated nodes up to currentStepIndex
            const allocatedNodes = new Set();
            const activeStepNodes = new Set();
            allocatedNodes.add(plan.root_id);

            const steps = resolvedPlan && resolvedPlan.steps ? resolvedPlan.steps : [];
            for (let i = 0; i < currentStepIndex; i++) {
                const s = steps[i];
                if (s && s.added_nodes) {
                    s.added_nodes.forEach(nid => {
                        allocatedNodes.add(nid);
                        if (i === currentStepIndex - 1) {
                            activeStepNodes.add(nid);
                        }
                    });
                }
            }

            // Draw Edges
            for (const [nid, node] of Object.entries(tree.nodes)) {
                if (!node.c) continue;
                const isNodeAllocated = allocatedNodes.has(node.id);
                for (const cid of node.c) {
                    const targetNode = tree.nodes[String(cid)];
                    if (!targetNode) continue;
                    // Draw each edge once (avoid duplicates by checking id ordering)
                    if (node.id < cid) {
                        const isTargetAllocated = allocatedNodes.has(targetNode.id);
                        const isAllocatedEdge = isNodeAllocated && isTargetAllocated;

                        const x1 = node.x * scale + offsetX;
                        const y1 = node.y * scale + offsetY;
                        const x2 = targetNode.x * scale + offsetX;
                        const y2 = targetNode.y * scale + offsetY;

                        // Cull out of bounds
                        if (Math.max(x1, x2) < -50 || Math.min(x1, x2) > canvasWidth + 50 ||
                            Math.max(y1, y2) < -50 || Math.min(y1, y2) > canvasHeight + 50) {
                            continue;
                        }

                        ctx.beginPath();
                        ctx.moveTo(x1, y1);
                        ctx.lineTo(x2, y2);

                        if (isAllocatedEdge) {
                            ctx.strokeStyle = isLight ? '#9a5b13' : '#f5c56b';
                            ctx.lineWidth = Math.max(2.2, 30 * scale);
                            ctx.shadowBlur = 10;
                            ctx.shadowColor = isLight ? 'rgba(154, 91, 19, 0.35)' : '#f59e0b';
                            ctx.stroke();
                            ctx.shadowBlur = 0;
                        } else {
                            ctx.strokeStyle = isLight ? 'rgba(118, 92, 58, 0.34)' : 'rgba(72, 90, 122, 0.42)';
                            ctx.lineWidth = Math.max(0.8, 12 * scale);
                            ctx.stroke();
                        }
                    }
                }
            }

            // Draw central Sorceress medallion around rootNode
            if (rootNode) {
                const rx = rootNode.x * scale + offsetX;
                const ry = rootNode.y * scale + offsetY;
                const medR = Math.max(26, 480 * scale);
                const grad = ctx.createRadialGradient(rx, ry, medR * 0.15, rx, ry, medR);
                if (isLight) {
                    grad.addColorStop(0, 'rgba(253, 244, 215, 0.92)');
                    grad.addColorStop(0.65, 'rgba(229, 217, 194, 0.95)');
                    grad.addColorStop(1, 'rgba(216, 200, 171, 0.95)');
                } else {
                    grad.addColorStop(0, 'rgba(30, 58, 138, 0.78)');
                    grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.92)');
                    grad.addColorStop(1, 'rgba(245, 197, 107, 0.45)');
                }
                ctx.beginPath();
                ctx.arc(rx, ry, medR, 0, 2 * Math.PI);
                ctx.fillStyle = grad;
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = isLight ? '#9a5b13' : '#c89b3c';
                ctx.stroke();
            }

            // Draw Nodes
            const nodeScale = Math.max(0.65, Math.min(1.8, scale * 13));
            for (const [nid, node] of Object.entries(tree.nodes)) {
                const x = node.x * scale + offsetX;
                const y = node.y * scale + offsetY;

                if (x < -40 || x > canvasWidth + 40 || y < -40 || y > canvasHeight + 40) continue;

                const isAllocated = allocatedNodes.has(node.id);
                const isActiveAdded = activeStepNodes.has(node.id);
                const isRoot = node.id === plan.root_id;

                const baseRadius = node.k ? 8 : node.n ? 5 : 2.6;
                const radius = baseRadius * nodeScale;

                const iconDrawn =
                    !isRoot &&
                    !isAttributeNode(node) &&
                    window.PoE2TreeIcons &&
                    typeof window.PoE2TreeIcons.drawNodeIcon === 'function' &&
                    window.PoE2TreeIcons.drawNodeIcon(
                        ctx,
                        node,
                        x,
                        y,
                        isActiveAdded ? Math.max(radius, 6.5 * nodeScale) : radius,
                        {
                            isLight,
                            isAllocated,
                            isActive: isActiveAdded,
                            artUrlFn: utils && typeof utils.artUrl === 'function' ? utils.artUrl : null,
                        },
                        draw
                    );

                if (iconDrawn) {
                    if (isActiveAdded) {
                        ctx.beginPath();
                        ctx.arc(x, y, Math.max(radius, 6.5 * nodeScale) + 4 * scale, 0, 2 * Math.PI);
                        ctx.strokeStyle = 'rgba(245, 197, 107, 0.85)';
                        ctx.lineWidth = 2.2;
                        ctx.stroke();
                    }
                    continue;
                }

                ctx.beginPath();
                ctx.arc(x, y, radius, 0, 2 * Math.PI);

                if (isRoot) {
                    ctx.fillStyle = '#fbbf24';
                    ctx.fill();
                    ctx.lineWidth = 3;
                    ctx.strokeStyle = '#ffffff';
                    ctx.stroke();
                } else if (isActiveAdded) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fill();
                    ctx.lineWidth = 4;
                    ctx.strokeStyle = '#f59e0b';
                    ctx.stroke();
                    // Outer halo
                    ctx.beginPath();
                    ctx.arc(x, y, radius + 4 * scale, 0, 2 * Math.PI);
                    ctx.strokeStyle = 'rgba(245, 197, 107, 0.8)';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                } else if (isAllocated) {
                    if (isAttributeNode(node)) {
                        const attrMeta = ATTR_META[getNodeAttrKey(node)];
                        const attrR = Math.max(radius, 3.6 * nodeScale);
                        ctx.beginPath();
                        ctx.arc(x, y, attrR, 0, 2 * Math.PI);
                        ctx.fillStyle = attrMeta.color;
                        ctx.fill();
                        ctx.lineWidth = 1.8;
                        ctx.strokeStyle = '#f5c56b';
                        ctx.stroke();
                        if (attrR >= 4.2) {
                            ctx.font = `bold ${Math.max(7, Math.round(attrR * 1.15))}px sans-serif`;
                            ctx.fillStyle = '#ffffff';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(attrMeta.letter, x, y + 0.5);
                            ctx.textBaseline = 'alphabetic';
                        }
                    } else {
                        ctx.fillStyle = '#fbbf24';
                        ctx.fill();
                        ctx.lineWidth = 1.5;
                        ctx.strokeStyle = '#d97706';
                        ctx.stroke();
                    }
                } else {
                    if (node.k) {
                        ctx.fillStyle = isLight ? '#b45309' : '#92400e';
                        ctx.strokeStyle = isLight ? '#78350f' : '#b45309';
                    } else if (node.n) {
                        ctx.fillStyle = isLight ? '#756652' : '#64748b';
                        ctx.strokeStyle = isLight ? '#44403c' : '#475569';
                    } else {
                        ctx.fillStyle = isLight ? '#d6ccb8' : '#334155';
                        ctx.strokeStyle = isLight ? '#a89a82' : '#1e293b';
                    }
                    ctx.fill();
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            }

            // Draw Central Class Medallion text/emblem if root is visible
            if (rootNode) {
                const rx = rootNode.x * scale + offsetX;
                const ry = rootNode.y * scale + offsetY;
                if (rx >= 0 && rx <= canvasWidth && ry >= 0 && ry <= canvasHeight) {
                    ctx.font = `bold ${Math.max(10, 12 * scale)}px sans-serif`;
                    ctx.fillStyle = isLight ? '#784209' : '#f5c56b';
                    ctx.textAlign = 'center';
                    const clsLabel = String(buildData.character_class || plan.class_name || 'SORCERESS').toUpperCase();
                    ctx.fillText(clsLabel, rx, ry - Math.max(22, 340 * scale));
                }
            }
        }
    }

    return { render };
})();