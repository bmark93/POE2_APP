/**
 * PoE 2 Price Checker Component
 * Exposes window.PoE2PriceChecker = { init(containerEl, utils) }
 */
(function() {
    'use strict';

    let currentLeague = 'Conquerors of Wraeclast';
    let leagues = ['Conquerors of Wraeclast'];
    let rates = { divine: 1.0, exalted: 114.9, chaos: 21.69 };
    let economyItems = [];
    let activeSubTab = 'text'; // 'text' or 'image'
    
    let parsedItem = null;
    let matchedMods = [];
    let searchResult = null;
    let isChecking = false;
    let isParsing = false;
    let errorMessage = null;
    let currentImageDataUrl = null;

    // Search settings state
    let rollTolerance = 80;
    let onlineOnly = true;
    let matchBaseType = false;
    let matchIlvl = false;
    let preferNinja = true;

    async function init(containerEl, utils) {
        if (!containerEl) return;
        
        renderBase(containerEl, utils);
        await loadLeaguesAndEconomy(containerEl, utils);
    }

    async function loadLeaguesAndEconomy(containerEl, utils) {
        try {
            const [leaguesRes, econRes] = await Promise.all([
                fetch('/api/price/leagues').then(r => r.json()).catch(() => ({ leagues: ['Conquerors of Wraeclast'] })),
                fetch(`/api/price/economy?league=${encodeURIComponent(currentLeague)}&category=Currency`).then(r => r.json()).catch(() => null)
            ]);

            if (leaguesRes && leaguesRes.leagues && leaguesRes.leagues.length > 0) {
                leagues = leaguesRes.leagues;
                if (!leagues.includes(currentLeague)) {
                    currentLeague = leagues[0];
                }
            }

            if (econRes) {
                if (econRes.rates) {
                    rates = econRes.rates;
                }
                if (econRes.items) {
                    economyItems = econRes.items;
                }
            }
        } catch (err) {
            console.error('Failed to load initial price data:', err);
        }

        renderBase(containerEl, utils);
    }

    function renderBase(containerEl, utils) {
        containerEl.innerHTML = `
            <div class="flex flex-col h-full bg-slate-900/90 text-slate-100 select-none overflow-y-auto">
                <!-- Top Economy Strip -->
                <div class="flex flex-wrap items-center justify-between px-4 py-3 bg-slate-950 border-b border-slate-800 gap-3 shadow-md">
                    <div class="flex items-center space-x-3 flex-wrap gap-y-2">
                        <div class="flex items-center space-x-2">
                            <span class="text-amber-400 font-bold tracking-wide text-sm flex items-center gap-1">💰 Price Checker</span>
                            <span class="text-xs text-slate-500">|</span>
                            <label for="pc-league-select" class="text-xs text-slate-400 font-medium">League:</label>
                            <select id="pc-league-select" class="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded px-2.5 py-1.5 focus:outline-none focus:border-amber-500">
                                ${leagues.map(l => `<option value="${utils.escapeHtml(l)}" ${l === currentLeague ? 'selected' : ''}>${utils.escapeHtml(l)}</option>`).join('')}
                            </select>
                        </div>

                        <div class="flex items-center space-x-2 bg-slate-900/80 px-3 py-1 rounded border border-slate-800 text-xs text-slate-300">
                            <span class="text-slate-400 font-medium">poe.ninja rates:</span>
                            <span class="text-amber-300 font-semibold">1 Divine = ${rates.exalted || 114.9} Exalted</span>
                            <span class="text-slate-500">|</span>
                            <span class="text-cyan-300 font-semibold">1 Divine = ${rates.chaos || 21.69} Chaos</span>
                            <button id="pc-refresh-btn" class="ml-2 text-slate-400 hover:text-amber-400 transition" title="Frissítés">🔄</button>
                        </div>
                    </div>

                    <div class="flex items-center">
                        <div class="bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs px-3 py-1.5 rounded-lg flex items-center space-x-2">
                            <span>💡</span>
                            <span>Claude MCP: fotózd le / másold be Claude-nak és kérdezd meg az árát!</span>
                        </div>
                    </div>
                </div>

                <!-- 2-Column Main Grid -->
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 flex-1">
                    <!-- Left Column (5 cols): Item Input & Mod Matcher -->
                    <div class="lg:col-span-5 flex flex-col space-y-4">
                        <!-- Input Card -->
                        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col space-y-3">
                            <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                                <div class="flex space-x-1 bg-slate-900 p-0.5 rounded border border-slate-800">
                                    <button data-subtab="text" class="pc-subtab-btn px-3 py-1 text-xs font-semibold rounded transition ${activeSubTab === 'text' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-slate-400 hover:text-slate-200'}">📋 Ctrl+C Szöveg</button>
                                    <button data-subtab="image" class="pc-subtab-btn px-3 py-1 text-xs font-semibold rounded transition ${activeSubTab === 'image' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-slate-400 hover:text-slate-200'}">📷 Kép / Cmd+V</button>
                                </div>
                                <div class="flex items-center space-x-1">
                                    <span class="text-xs text-slate-500 mr-1">Demo:</span>
                                    <button data-demo="rare-ring" class="pc-demo-btn text-[10px] bg-slate-900 hover:bg-slate-800 text-yellow-400 border border-slate-700 px-2 py-0.5 rounded">Ring</button>
                                    <button data-demo="unique-helm" class="pc-demo-btn text-[10px] bg-slate-900 hover:bg-slate-800 text-amber-400 border border-slate-700 px-2 py-0.5 rounded">Helm</button>
                                    <button data-demo="exalted-orb" class="pc-demo-btn text-[10px] bg-slate-900 hover:bg-slate-800 text-emerald-400 border border-slate-700 px-2 py-0.5 rounded">Currency</button>
                                </div>
                            </div>

                            ${activeSubTab === 'text' ? `
                                <div class="flex flex-col space-y-2">
                                    <label for="pc-text-input" class="text-xs text-slate-400">Illessze be a PoE 2 tárgy tooltipjét (Ctrl+C):</label>
                                    <textarea id="pc-text-input" rows="5" class="w-full bg-slate-900 border border-slate-700 rounded p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500 font-mono" placeholder="Rarity: Rare&#10;Vortex Band&#10;Golden Ring&#10;--------&#10;Item Level: 82..."></textarea>
                                    <button id="pc-parse-text-btn" class="w-full bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs py-2 px-4 rounded transition shadow flex items-center justify-center space-x-2">
                                        <span>${isParsing ? 'Elemzés...' : 'Elemzés (Parse Item)'}</span>
                                    </button>
                                </div>
                            ` : `
                                <div class="flex flex-col space-y-2">
                                    <div id="pc-dropzone" class="${currentImageDataUrl ? 'hidden ' : ''}border-2 border-dashed border-slate-700 hover:border-amber-500 rounded-lg p-6 text-center cursor-pointer bg-slate-900/50 transition flex flex-col items-center justify-center space-y-2">
                                        <span class="text-2xl">📷</span>
                                        <span class="text-xs text-slate-300 font-medium">Húzza ide a képet, kattintson a tallózáshoz, vagy nyomjon <kbd class="bg-slate-800 px-1.5 py-0.5 rounded text-amber-300">Cmd+V</kbd>-t</span>
                                        <span class="text-[10px] text-slate-500">PNG, JPG, WebP</span>
                                        <input type="file" id="pc-file-input" accept="image/*" class="hidden">
                                    </div>
                                    <div id="pc-image-preview-container" class="${currentImageDataUrl ? '' : 'hidden '}relative rounded overflow-hidden border border-slate-700 max-h-36 bg-slate-900 flex items-center justify-center p-2">
                                        <img id="pc-image-preview" src="${currentImageDataUrl ? utils.escapeHtml(currentImageDataUrl) : ''}" alt="Item preview" class="max-h-32 object-contain rounded">
                                        <button id="pc-clear-image-btn" class="absolute top-2 right-2 bg-slate-950/80 hover:bg-rose-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs">✕</button>
                                    </div>
                                    <button id="pc-parse-image-btn" class="w-full bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs py-2 px-4 rounded transition shadow flex items-center justify-center space-x-2">
                                        <span>${isParsing ? 'Kép elemzése...' : 'Kép Elemzése (OCR)'}</span>
                                    </button>
                                </div>
                            `}
                        </div>

                        <!-- Felismert Tárgy kártya -->
                        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col space-y-3">
                            <div class="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-2 flex justify-between items-center">
                                <span>Felismert Tárgy</span>
                                ${parsedItem ? renderRarityBadge(parsedItem.rarity, utils) : '<span class="text-slate-500">Nincs betöltve</span>'}
                            </div>

                            ${parsedItem ? `
                                <div class="flex flex-col space-y-2 bg-slate-900 p-3 rounded-lg border border-slate-800">
                                    <div class="flex items-center justify-between">
                                        <span class="text-sm font-bold ${getRarityTextColor(parsedItem.rarity)}">${utils.escapeHtml(parsedItem.name || parsedItem.baseType || 'Ismeretlen tárgy')}</span>
                                        ${(parsedItem.itemLevel || parsedItem.ilvl) ? `<span class="text-xs bg-slate-800 px-2 py-0.5 rounded text-slate-300">iLvl ${parsedItem.itemLevel || parsedItem.ilvl}</span>` : ''}
                                    </div>
                                    <div class="text-xs text-slate-400 flex items-center space-x-3 flex-wrap">
                                        <span>Base: <strong class="text-slate-200">${utils.escapeHtml(parsedItem.baseType || 'N/A')}</strong></span>
                                        ${parsedItem.quality ? `<span>Quality: <strong class="text-emerald-400">+${parsedItem.quality}%</strong></span>` : ''}
                                        ${parsedItem.corrupted ? `<span class="text-rose-400 font-semibold">Corrupted</span>` : ''}
                                    </div>
                                </div>
                            ` : `
                                <div class="text-xs text-slate-500 italic py-4 text-center">
                                    Illesszen be egy tárgyat vagy kattintson egy Demo gombra a bal oldalon.
                                </div>
                            `}
                        </div>

                        <!-- Mod Matcher lista -->
                        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col space-y-3 flex-1">
                            <div class="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-2 flex justify-between items-center">
                                <span>Mod Matcher Szűrők</span>
                                <span class="text-[10px] text-slate-500">${matchedMods.length} mod</span>
                            </div>

                            <div class="flex flex-col space-y-2 max-h-60 overflow-y-auto pr-1">
                                ${matchedMods.length > 0 ? matchedMods.map((m, idx) => `
                                    <div class="flex items-center justify-between bg-slate-900 p-2 rounded border border-slate-800 gap-2 text-xs">
                                        <div class="flex items-center space-x-2 flex-1">
                                            <input type="checkbox" data-mod-idx="${idx}" class="pc-mod-checkbox rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-0" ${m.enabled !== false ? 'checked' : ''}>
                                            <span class="text-slate-200 flex-1 truncate" title="${utils.escapeHtml(m.text)}">${utils.escapeHtml(m.text)}</span>
                                        </div>
                                        <div class="flex items-center space-x-1.5">
                                            <span class="text-[10px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20">${m.score != null ? Math.round(m.score * 100) : (m.confidence || 0)}%</span>
                                            <input type="number" data-mod-min-idx="${idx}" value="${m.minRoll != null ? m.minRoll : ''}" placeholder="min" class="pc-mod-min w-14 bg-slate-950 border border-slate-700 text-center rounded px-1 py-0.5 text-slate-200 text-xs" title="Min roll">
                                        </div>
                                    </div>
                                `).join('') : `
                                    <div class="text-xs text-slate-500 italic py-6 text-center">
                                        Nincsenek felismert modok.
                                    </div>
                                `}
                            </div>
                        </div>

                        <!-- Keresési beállítások & Action -->
                        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col space-y-3">
                            <div class="flex flex-col space-y-2">
                                <div class="flex justify-between items-center text-xs text-slate-300">
                                    <span>Roll Tolerance: <strong class="text-amber-400">${rollTolerance}%</strong></span>
                                    <span class="text-[10px] text-slate-500">Min stat értékesítés</span>
                                </div>
                                <input type="range" id="pc-tolerance-range" min="60" max="100" value="${rollTolerance}" class="w-full accent-amber-500 cursor-pointer">
                            </div>

                            <div class="grid grid-cols-2 gap-2 text-xs text-slate-300 pt-1">
                                <label class="flex items-center space-x-2 cursor-pointer">
                                    <input type="checkbox" id="pc-chk-online" class="rounded border-slate-700 bg-slate-900 text-amber-500" ${onlineOnly ? 'checked' : ''}>
                                    <span>Online only</span>
                                </label>
                                <label class="flex items-center space-x-2 cursor-pointer">
                                    <input type="checkbox" id="pc-chk-base" class="rounded border-slate-700 bg-slate-900 text-amber-500" ${matchBaseType ? 'checked' : ''}>
                                    <span>Base Type egyezés</span>
                                </label>
                                <label class="flex items-center space-x-2 cursor-pointer">
                                    <input type="checkbox" id="pc-chk-ilvl" class="rounded border-slate-700 bg-slate-900 text-amber-500" ${matchIlvl ? 'checked' : ''}>
                                    <span>iLvl egyezés</span>
                                </label>
                                <label class="flex items-center space-x-2 cursor-pointer">
                                    <input type="checkbox" id="pc-chk-ninja" class="rounded border-slate-700 bg-slate-900 text-amber-500" ${preferNinja ? 'checked' : ''}>
                                    <span>Prefer poe.ninja</span>
                                </label>
                            </div>

                            <button id="pc-check-btn" class="w-full bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-slate-950 font-extrabold text-sm py-3 px-4 rounded-xl transition shadow-lg flex items-center justify-center space-x-2 mt-2">
                                <span>${isChecking ? 'Keresés folyamatban...' : '💰 Ár ellenőrzése'}</span>
                            </button>
                        </div>
                    </div>

                    <!-- Right Column (7 cols): Market Price & Listings -->
                    <div class="lg:col-span-7 flex flex-col space-y-4">
                        ${errorMessage ? `
                            <div class="bg-rose-950/80 border border-rose-600/50 text-rose-200 px-4 py-3 rounded-xl flex items-center justify-between text-xs shadow-lg">
                                <div class="flex items-center space-x-2">
                                    <span>⚠️</span>
                                    <span>${utils.escapeHtml(errorMessage)}</span>
                                </div>
                                <button id="pc-dismiss-error" class="text-rose-400 hover:text-rose-200 font-bold">✕</button>
                            </div>
                        ` : ''}

                        <!-- Ár Összefoglaló KPI kártyák -->
                        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div class="bg-slate-950 border border-slate-800 rounded-xl p-3 shadow flex flex-col justify-between">
                                <span class="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Minimum Ár</span>
                                <div class="mt-2">
                                    <div class="text-base font-extrabold text-slate-200">
                                        ${searchResult && searchResult.summary && searchResult.summary.minPrice != null ? `${utils.escapeHtml(searchResult.summary.minPrice)} Ex` : '—'}
                                    </div>
                                    <div class="text-[10px] text-slate-400">
                                        ${searchResult && searchResult.summary ? `${searchResult.summary.minDivine || 0} Div / ${searchResult.summary.minExalted || 0} Ex` : 'Nincs adat'}
                                    </div>
                                </div>
                            </div>

                            <div class="bg-slate-950 border border-amber-500/40 rounded-xl p-3 shadow flex flex-col justify-between bg-amber-500/5">
                                <span class="text-[10px] uppercase font-bold text-amber-400 tracking-wider">Medián Ár (Fő)</span>
                                <div class="mt-2">
                                    <div class="text-base font-extrabold text-amber-300">
                                        ${searchResult && searchResult.summary && searchResult.summary.medianPrice != null ? `${utils.escapeHtml(searchResult.summary.medianPrice)} Ex` : '—'}
                                    </div>
                                    <div class="text-[10px] text-amber-400/80">
                                        ${searchResult && searchResult.summary ? `${searchResult.summary.medianDivine || 0} Div / ${searchResult.summary.medianExalted || 0} Ex` : 'Nincs adat'}
                                    </div>
                                </div>
                            </div>

                            <div class="bg-slate-950 border border-slate-800 rounded-xl p-3 shadow flex flex-col justify-between">
                                <span class="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Találatok & Forrás</span>
                                <div class="mt-2 flex items-baseline justify-between">
                                    <div class="text-base font-extrabold text-slate-200">
                                        ${searchResult && searchResult.summary ? searchResult.summary.total : 0} <span class="text-xs font-normal text-slate-400">db</span>
                                    </div>
                                    <span class="text-[10px] px-2 py-0.5 rounded font-bold ${searchResult && searchResult.source === 'poe.ninja' ? 'bg-cyan-500/10 text-cyan-300 border border-cyan-500/20' : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'}">
                                        ${searchResult ? searchResult.source : 'trade2'}
                                    </span>
                                </div>
                            </div>

                            <div class="bg-slate-950 border border-slate-800 rounded-xl p-3 shadow flex flex-col justify-between items-center justify-center">
                                ${searchResult && searchResult.tradeUrl ? `
                                    <a href="${utils.safeHttpUrl(searchResult.tradeUrl)}" target="_blank" rel="noopener noreferrer" class="w-full h-full bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs py-2 px-3 rounded-lg transition shadow flex items-center justify-center space-x-1.5 text-center">
                                        <span>Megnyitás Trade-en</span>
                                        <span>↗</span>
                                    </a>
                                ` : `
                                    <button disabled class="w-full h-full bg-slate-900 text-slate-600 font-bold text-xs py-2 px-3 rounded-lg cursor-not-allowed">
                                        Trade link nincs
                                    </button>
                                `}
                            </div>
                        </div>

                        <!-- Élő Listingek táblázat -->
                        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col space-y-3 flex-1">
                            <div class="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-2 flex justify-between items-center">
                                <span>Élő Listingek & Piaci Elemzés</span>
                                <span class="text-[10px] text-slate-500">${searchResult && searchResult.listings ? searchResult.listings.length : 0} listázva</span>
                            </div>

                            <div class="overflow-x-auto flex-1 min-h-[320px]">
                                ${searchResult && searchResult.listings && searchResult.listings.length > 0 ? `
                                    <table class="w-full text-left border-collapse text-xs">
                                        <thead>
                                            <tr class="border-b border-slate-800 text-slate-400">
                                                <th class="py-2 px-3">Ár</th>
                                                <th class="py-2 px-3">Ex. Ekvivalens</th>
                                                <th class="py-2 px-3">Tárgy / Base</th>
                                                <th class="py-2 px-3">iLvl</th>
                                                <th class="py-2 px-3">Eladó</th>
                                                <th class="py-2 px-3">Indexelve</th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-slate-900">
                                            ${searchResult.listings.map(l => {
                                                const priceStr = (l.price && typeof l.price === 'object') ? `${l.price.amount} ${l.price.currency}` : (l.price || '—');
                                                const itemObj = l.item || {};
                                                const itemLabel = [itemObj.name, itemObj.typeLine || itemObj.baseType].filter(Boolean).join(' ') || l.name || l.baseType || (parsedItem && (parsedItem.name || parsedItem.baseType)) || '—';
                                                const ilvlVal = itemObj.ilvl || l.ilvl || '—';
                                                const sellerStr = l.account || l.accountName || l.seller || 'Unknown';
                                                const indexedStr = l.indexed ? new Date(l.indexed).toLocaleString('hu-HU') : 'nemrég';
                                                return `
                                                <tr class="hover:bg-slate-900/60 transition">
                                                    <td class="py-2 px-3 font-bold text-amber-300">${utils.escapeHtml(priceStr)}</td>
                                                    <td class="py-2 px-3 text-slate-300">${l.exaltedEquiv != null ? `${l.exaltedEquiv} Ex` : '—'}</td>
                                                    <td class="py-2 px-3 text-slate-200 truncate max-w-[200px]" title="${utils.escapeHtml(itemLabel)}">${utils.escapeHtml(itemLabel)}</td>
                                                    <td class="py-2 px-3 text-slate-400">${utils.escapeHtml(ilvlVal)}</td>
                                                    <td class="py-2 px-3 text-cyan-400 font-mono">${utils.escapeHtml(sellerStr)}</td>
                                                    <td class="py-2 px-3 text-slate-500 text-[10px]">${utils.escapeHtml(indexedStr)}</td>
                                                </tr>
                                            `;}).join('')}
                                        </tbody>
                                    </table>
                                ` : `
                                    <div class="flex flex-col items-center justify-center h-full py-16 text-center space-y-4">
                                        <div class="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-2xl text-amber-400">
                                            💰
                                        </div>
                                        <div class="max-w-md space-y-2">
                                            <h4 class="text-sm font-bold text-slate-200">Üdvözöljük a PoE 2 Ár Ellenőrzőben!</h4>
                                            <p class="text-xs text-slate-400">
                                                3 egyszerű módon kérhet le piaci árakat:
                                            </p>
                                            <ul class="text-xs text-slate-300 text-left space-y-1 bg-slate-900 p-3 rounded border border-slate-800">
                                                <li>1. <strong>Ctrl+C Szöveg:</strong> Másolja ki a tárgyat a játékból és illessze be.</li>
                                                <li>2. <strong>Demo Gombok:</strong> Próbálja ki a minta ring, helm vagy currency elemekkel.</li>
                                                <li>3. <strong>Claude MCP:</strong> Fotózza le vagy küldje el képen Claude-nak a tárgyat!</li>
                                            </ul>
                                        </div>
                                    </div>
                                `}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        attachEventListeners(containerEl, utils);
    }

    function renderRarityBadge(rarity, utils) {
        const r = (rarity || '').toLowerCase();
        let bg = 'bg-slate-800 text-slate-300 border-slate-700';
        if (r === 'unique') bg = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
        else if (r === 'rare') bg = 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40';
        else if (r === 'magic') bg = 'bg-blue-500/20 text-blue-300 border-blue-500/40';
        else if (r === 'currency') bg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';

        return `<span class="text-[10px] px-2 py-0.5 rounded border font-bold uppercase ${bg}">${utils.escapeHtml(rarity || 'Normal')}</span>`;
    }

    function getRarityTextColor(rarity) {
        const r = (rarity || '').toLowerCase();
        if (r === 'unique') return 'text-amber-400';
        if (r === 'rare') return 'text-yellow-300';
        if (r === 'magic') return 'text-blue-300';
        if (r === 'currency') return 'text-emerald-400';
        return 'text-slate-100';
    }

    function attachEventListeners(containerEl, utils) {
        // League select change
        const leagueSelect = containerEl.querySelector('#pc-league-select');
        if (leagueSelect) {
            leagueSelect.addEventListener('change', async (e) => {
                currentLeague = e.target.value;
                await loadLeaguesAndEconomy(containerEl, utils);
            });
        }

        // Refresh button
        const refreshBtn = containerEl.querySelector('#pc-refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', async () => {
                await loadLeaguesAndEconomy(containerEl, utils);
            });
        }

        // Subtabs
        containerEl.querySelectorAll('.pc-subtab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                activeSubTab = e.currentTarget.getAttribute('data-subtab');
                renderBase(containerEl, utils);
            });
        });

        // Demo buttons
        containerEl.querySelectorAll('.pc-demo-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const preset = e.currentTarget.getAttribute('data-demo');
                await parseItemPayload({ demo: true, demoPreset: preset }, containerEl, utils);
            });
        });

        // Parse Text button
        const parseTextBtn = containerEl.querySelector('#pc-parse-text-btn');
        if (parseTextBtn) {
            parseTextBtn.addEventListener('click', async () => {
                const textInput = containerEl.querySelector('#pc-text-input');
                const text = textInput ? textInput.value : '';
                if (!text.trim()) {
                    errorMessage = 'Kérjük, illesszen be egy tárgy szöveget!';
                    renderBase(containerEl, utils);
                    return;
                }
                await parseItemPayload({ text }, containerEl, utils);
            });
        }

        // Parse Image button
        const parseImageBtn = containerEl.querySelector('#pc-parse-image-btn');
        if (parseImageBtn) {
            parseImageBtn.addEventListener('click', async () => {
                const previewImg = containerEl.querySelector('#pc-image-preview');
                const imageDataUrl = currentImageDataUrl || (previewImg && previewImg.src && !previewImg.src.endsWith('/') ? previewImg.src : null);
                if (!imageDataUrl) {
                    errorMessage = 'Kérjük, töltsön fel vagy illesszen be egy képet!';
                    renderBase(containerEl, utils);
                    return;
                }
                await parseItemPayload({ imageDataUrl }, containerEl, utils);
            });
        }

        // Dropzone & File input
        const dropzone = containerEl.querySelector('#pc-dropzone');
        const fileInput = containerEl.querySelector('#pc-file-input');
        if (dropzone && fileInput) {
            dropzone.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) handleImageFile(file, containerEl, utils);
            });

            dropzone.addEventListener('dragover', (e) => {
                e.preventDefault();
                dropzone.classList.add('border-amber-500', 'bg-amber-500/5');
            });
            dropzone.addEventListener('dragleave', () => {
                dropzone.classList.remove('border-amber-500', 'bg-amber-500/5');
            });
            dropzone.addEventListener('drop', (e) => {
                e.preventDefault();
                dropzone.classList.remove('border-amber-500', 'bg-amber-500/5');
                const file = e.dataTransfer.files[0];
                if (file) handleImageFile(file, containerEl, utils);
            });
        }

        // Clear image button
        const clearImageBtn = containerEl.querySelector('#pc-clear-image-btn');
        if (clearImageBtn) {
            clearImageBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const previewContainer = containerEl.querySelector('#pc-image-preview-container');
                const previewImg = containerEl.querySelector('#pc-image-preview');
                currentImageDataUrl = null;
                if (previewImg) previewImg.src = '';
                if (previewContainer) previewContainer.classList.add('hidden');
                if (dropzone) dropzone.classList.remove('hidden');
            });
        }

        // Global paste listener for image tab
        if (activeSubTab === 'image') {
            const pasteHandler = (e) => {
                const items = e.clipboardData || e.originalEvent.clipboardData;
                if (items && items.items) {
                    for (let i = 0; i < items.items.length; i++) {
                        if (items.items[i].type.indexOf('image') !== -1) {
                            const file = items.items[i].getAsFile();
                            if (file) {
                                handleImageFile(file, containerEl, utils);
                                e.preventDefault();
                            }
                        }
                    }
                }
            };
            document.removeEventListener('paste', window._pcPasteHandler);
            window._pcPasteHandler = pasteHandler;
            document.addEventListener('paste', pasteHandler);
        }

        // Mod checkboxes & min rolls
        containerEl.querySelectorAll('.pc-mod-checkbox').forEach(chk => {
            chk.addEventListener('change', (e) => {
                const idx = parseInt(e.currentTarget.getAttribute('data-mod-idx'), 10);
                if (!isNaN(idx) && matchedMods[idx]) {
                    matchedMods[idx].enabled = e.currentTarget.checked;
                }
            });
        });

        containerEl.querySelectorAll('.pc-mod-min').forEach(inp => {
            inp.addEventListener('input', (e) => {
                const idx = parseInt(e.currentTarget.getAttribute('data-mod-min-idx'), 10);
                if (!isNaN(idx) && matchedMods[idx]) {
                    matchedMods[idx].minRoll = parseFloat(e.currentTarget.value) || 0;
                }
            });
        });

        // Settings inputs
        const toleranceRange = containerEl.querySelector('#pc-tolerance-range');
        if (toleranceRange) {
            toleranceRange.addEventListener('input', (e) => {
                rollTolerance = parseInt(e.target.value, 10);
                const display = containerEl.querySelector('#pc-tolerance-range').previousElementSibling.querySelector('strong');
                if (display) display.textContent = `${rollTolerance}%`;
            });
        }

        const chkOnline = containerEl.querySelector('#pc-chk-online');
        if (chkOnline) chkOnline.addEventListener('change', (e) => { onlineOnly = e.target.checked; });

        const chkBase = containerEl.querySelector('#pc-chk-base');
        if (chkBase) chkBase.addEventListener('change', (e) => { matchBaseType = e.target.checked; });

        const chkIlvl = containerEl.querySelector('#pc-chk-ilvl');
        if (chkIlvl) chkIlvl.addEventListener('change', (e) => { matchIlvl = e.target.checked; });

        const chkNinja = containerEl.querySelector('#pc-chk-ninja');
        if (chkNinja) chkNinja.addEventListener('change', (e) => { preferNinja = e.target.checked; });

        // Check price button
        const checkBtn = containerEl.querySelector('#pc-check-btn');
        if (checkBtn) {
            checkBtn.addEventListener('click', async () => {
                await executePriceCheck(containerEl, utils);
            });
        }

        // Dismiss error
        const dismissErrorBtn = containerEl.querySelector('#pc-dismiss-error');
        if (dismissErrorBtn) {
            dismissErrorBtn.addEventListener('click', () => {
                errorMessage = null;
                renderBase(containerEl, utils);
            });
        }
    }

    function handleImageFile(file, containerEl, utils) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const dataUrl = e.target.result;
            currentImageDataUrl = dataUrl;
            const previewContainer = containerEl.querySelector('#pc-image-preview-container');
            const previewImg = containerEl.querySelector('#pc-image-preview');
            const dropzone = containerEl.querySelector('#pc-dropzone');
            if (previewImg) previewImg.src = dataUrl;
            if (previewContainer) previewContainer.classList.remove('hidden');
            if (dropzone) dropzone.classList.add('hidden');
        };
        reader.readAsDataURL(file);
    }

    async function parseItemPayload(payload, containerEl, utils) {
        isParsing = true;
        errorMessage = null;
        renderBase(containerEl, utils);

        try {
            const res = await fetch('/api/price/parse', {
                method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (res.ok && data && data.item) {
                parsedItem = data.item;
                matchedMods = (data.matchedMods || []).map(m => ({
                    ...m,
                    enabled: Boolean(m.enabled),
                    minRoll: m.value != null ? Math.floor(Number(m.value) * (rollTolerance / 100)) : ''
                }));
            } else {
                errorMessage = (data && (data.detail || data.error)) || 'Nem sikerült elemezni a tárgyat.';
            }
        } catch (err) {
            console.error('Parse error:', err);
            errorMessage = 'Hiba történt a tárgy elemzése közben.';
        } finally {
            isParsing = false;
            renderBase(containerEl, utils);
        }
    }

    async function executePriceCheck(containerEl, utils) {
        if (!parsedItem) {
            errorMessage = 'Először elemezzen vagy válasszon ki egy tárgyat!';
            renderBase(containerEl, utils);
            return;
        }

        isChecking = true;
        errorMessage = null;
        renderBase(containerEl, utils);

        try {
            const reqBody = {
                item: parsedItem,
                league: currentLeague,
                rollTolerance,
                onlineOnly,
                matchBaseType,
                matchIlvl,
                selectedMods: matchedMods.filter(m => m.enabled),
                preferNinja
            };

            const res = await fetch('/api/price/check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqBody)
            });
            const data = await res.json();
            if (data) {
                searchResult = data;
                if (data.error) {
                    errorMessage = data.error;
                }
                if (data.rates) {
                    rates = data.rates;
                }
            } else {
                errorMessage = 'Nem érkezett válasz a szervertől.';
            }
        } catch (err) {
            console.error('Price check error:', err);
            errorMessage = 'Hiba történt az ár ellenőrzése közben.';
        } finally {
            isChecking = false;
            renderBase(containerEl, utils);
        }
    }

    window.PoE2PriceChecker = {
        init
    };
})();
