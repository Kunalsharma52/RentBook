(() => {
    const page = location.pathname.split('/').pop().replace('.html', '') || 'index';

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    if (!localStorage.getItem('rentbook_session')) {
        return location.replace('login.html');
    }

    const KEY = 'rentbook_data';

    const blank = {
        properties: [],
        rooms: [],
        tenants: [],
        rent: [],
        electricity: [],
        payments: [],
        expenses: [],
        settings: {
            owner: '',
            rate: 8
        }
    };

    const load = () => {
        try {
            return {
                ...blank,
                ...JSON.parse(localStorage.getItem(KEY) || '{}')
            };
        } catch {
            return structuredClone(blank);
        }
    };

    let db = load();
    let query = '';

    const save = () => {
        localStorage.setItem(KEY, JSON.stringify(db));
        render();
    };

    const $ = s => document.querySelector(s);

    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

    const money = n => '₹' + Number(n || 0).toLocaleString('en-IN');

    const today = () => new Date(
        Date.now() - new Date().getTimezoneOffset() * 6e4
    ).toISOString().slice(0, 10);

    const month = () => today().slice(0, 7);

    const get = (c, id) => db[c].find(x => x.id === id) || {};

    const roomName = id => {
        const r = get('rooms', id);
        return r.id ? `${r.number}, ${get('properties', r.property).name}` : '';
    };

    const tName = id => get('tenants', id).name || '';

    const paid = (type, b) => db.payments
        .filter(p => p.tenant === b.tenant && p.month === b.month && p.type === type)
        .reduce((s, p) => s + +p.amount, 0);

    const bill = (c, b) => c === 'rent'
        ? +b.amount
        : Math.round((b.curr - b.prev) * b.rate);

    const dues = () => ['rent', 'electricity']
        .flatMap(c => db[c].map(b => ({
            tenant: b.tenant,
            month: b.month,
            type: c === 'rent' ? 'Rent' : 'Electricity',
            due: bill(c, b) - paid(c === 'rent' ? 'Rent' : 'Electricity', b)
        })))
        .filter(d => d.due > 0);

    const opts = c => () => db[c]
        .filter(x => c !== 'tenants' || x.status !== 'Left' || page === 'payments')
        .map(x => [
            x.id,
            c === 'rooms' ? roomName(x.id) : x.name
        ]);

    const sum = (a, f = 'amount') => a.reduce((s, x) => s + +x[f], 0);

    // field: [key, label, type or options, optional]

    const tenantF = ['tenant', 'Tenant', opts('tenants')];

    const P = {
        properties: {
            t: 'Properties',
            f: [
                ['name', 'Property name'],
                ['city', 'City'],
                ['address', 'Address', 'text', 1]
            ],
            cols: {
                Property: x => x.name,
                City: x => x.city,
                Rooms: x => db.rooms.filter(r => r.property === x.id).length
            }
        },

        rooms: {
            t: 'Rooms',
            f: [
                ['number', 'Room number'],
                ['property', 'Property', opts('properties')],
                ['rent', 'Monthly rent (₹)', 'number'],
                ['rate', 'Rate per unit (₹)', 'number']
            ],
            cols: {
                Room: x => x.number,
                Property: x => get('properties', x.property).name,
                Rent: x => money(x.rent),
                Tenant: x => db.tenants.find(
                    t => t.room === x.id && t.status !== 'Left'
                )?.name || 'Vacant'
            }
        },

        tenants: {
            t: 'Tenants',
            f: [
                ['name', 'Full name'],
                ['phone', 'Phone', 'tel'],
                ['room', 'Room', opts('rooms')],
                ['joined', 'Move-in date', 'date'],
                ['status', 'Status', () => [
                    ['Active', 'Active'],
                    ['Left', 'Left']
                ]],
                ['email', 'Email', 'email', 1],
                ['notes', 'Notes', 'text', 1]
            ],
            cols: {
                Name: x => x.name,
                Phone: x => x.phone,
                Room: x => roomName(x.room),
                'Moved in': x => x.joined,
                Status: x => x.status
            }
        },

        rent: {
            t: 'Rent',
            f: [
                tenantF,
                ['month', 'Month', 'month'],
                ['amount', 'Amount (₹)', 'number']
            ],
            bill: 'Rent'
        },

        electricity: {
            t: 'Electricity',
            f: [
                tenantF,
                ['month', 'Month', 'month'],
                ['prev', 'Previous reading', 'number'],
                ['curr', 'Current reading', 'number'],
                ['rate', 'Rate per unit (₹)', 'number']
            ],
            bill: 'Electricity'
        },

        payments: {
            t: 'Payments',
            f: [
                tenantF,
                ['type', 'Payment for', () => [
                    ['Rent', 'Rent'],
                    ['Electricity', 'Electricity']
                ]],
                ['month', 'Month', 'month'],
                ['amount', 'Amount (₹)', 'number'],
                ['date', 'Paid on', 'date'],
                ['method', 'Method', () => ['UPI', 'Cash', 'Bank transfer'].map(v => [v, v])],
                ['ref', 'Reference', 'text', 1]
            ],
            cols: {
                Date: x => x.date,
                Tenant: x => tName(x.tenant),
                For: x => `${x.type} ${x.month}`,
                Method: x => x.method,
                Amount: x => money(x.amount)
            }
        },

        expenses: {
            t: 'Expenses',
            f: [
                ['title', 'Title'],
                ['property', 'Property', opts('properties')],
                ['category', 'Category'],
                ['amount', 'Amount (₹)', 'number'],
                ['date', 'Date', 'date']
            ],
            cols: {
                Date: x => x.date,
                Title: x => x.title,
                Property: x => get('properties', x.property).name,
                Category: x => x.category,
                Amount: x => money(x.amount)
            }
        }
    };

    for (const c of ['rent', 'electricity']) {
        P[c].cols = {
            Tenant: x => tName(x.tenant),
            Month: x => x.month,

            ...(c === 'electricity' ? {
                Units: x => x.curr - x.prev
            } : {}),

            Bill: x => money(bill(c, x)),
            Paid: x => money(paid(P[c].bill, x)),
            Balance: x => money(Math.max(0, bill(c, x) - paid(P[c].bill, x)))
        };
    }

    const table = (heads, rows) => rows.length
        ? `<table>
            <thead>
                <tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr>
            </thead>
            <tbody>
                ${rows.map(r => `
                    <tr>
                        ${r.map((v, i) => `<td data-l="${heads[i]}">${v}</td>`).join('')}
                    </tr>
                `).join('')}
            </tbody>
        </table>`
        : '<p class="empty">Nothing here yet.</p>';

    const stats = a => `
        <div class="stats">
            ${a.map(([l, v]) => `
                <div>
                    <span>${l}</span>
                    <strong>${v}</strong>
                </div>
            `).join('')}
        </div>
    `;

    const btn = (label, act, cls = '') =>
        `<button class="btn ${cls}" data-act="${act}">${label}</button>`;

    function body() {
        if (page === 'payments') {
            return history();
        }

        if (page === 'rent') {
            const cards = db.tenants.map(t => {
                const due = sum(dues().filter(d => d.tenant === t.id), 'due');

                if (t.status === 'Left' && !due) {
                    return '';
                }

                const billed = db.rent.some(
                    b => b.tenant === t.id && b.month === month()
                );

                return `
                    <article class="card">
                        <div class="row">
                            <span class="av">${esc(t.name.charAt(0).toUpperCase())}</span>

                            <div>
                                <b>${esc(t.name)}</b>
                                <small>${esc(roomName(t.room))}</small>
                            </div>

                            <em class="tag ${due || !billed ? 'due' : ''}">
                                ${due ? money(due) + ' due' : billed ? 'Paid' : 'Not billed'}
                            </em>
                        </div>

                        ${btn('Calculate bill &amp; pay', 'bill|' + t.id, 'main')}
                    </article>
                `;
            }).join('');

            const list = c => table(
                [...Object.keys(P[c].cols), 'Actions'],

                db[c].map(x => [
                    ...Object.values(P[c].cols).map(f => esc(f(x))),

                    btn('Edit', `bedit|${c}|${x.id}`) +
                    btn('Delete', `bdel|${c}|${x.id}`, 'danger')
                ])
            );

            return `
                <div class="cards">
                    ${cards || '<p class="empty">Add a property, room and tenant first.</p>'}
                </div>

                <details>
                    <summary>Rent bills</summary>
                    ${list('rent')}
                </details>

                <details>
                    <summary>Electricity bills</summary>
                    ${list('electricity')}
                </details>
            `;
        }

        if (page === 'index') {
            const occ = db.tenants.filter(t => t.status !== 'Left').length;

            const got = sum(
                db.payments.filter(p => p.date?.startsWith(month()))
            );

            const owed = sum(dues(), 'due');

            return `
                <section class="hero">
                    Collected this month
                    <strong>${money(got)}</strong>

                    <progress max="${got + owed || 1}" value="${got}"></progress>

                    ${got + owed ? Math.round(got * 100 / (got + owed)) : 0}%
                    of this month's collections plus all pending dues
                </section>

                ${stats([
                    ['Pending dues', money(owed)],
                    ['Occupied rooms', `${occ} of ${db.rooms.length}`],
                    ['Expenses this month', money(sum(db.expenses.filter(e => e.date?.startsWith(month()))))]
                ])}

                <h2>Who owes you</h2>

                ${table(
                    ['Tenant', 'For', 'Due', 'Action'],

                    dues().map(d => {
                        const t = get('tenants', d.tenant);

                        const phone = String(t.phone || '').replace(/\D/g, '');

                        const msg = encodeURIComponent(
                            `Hello ${t.name}, ${money(d.due)} is pending for ${d.type.toLowerCase()} (${d.month}).`
                        );

                        return [
                            esc(t.name),
                            `${d.type} ${d.month}`,
                            `<span class="tag due">${money(d.due)}</span>`,

                            btn('Bill &amp; pay', 'bill|' + d.tenant, 'main') +

                            `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${phone.length === 10 ? '91' : ''}${phone}?text=${msg}">Remind</a>`
                        ];
                    })
                )}
            `;
        }

        if (page === 'reports') {
            const ms = [
                ...new Set([
                    ...db.payments,
                    ...db.expenses
                ].map(x => x.date?.slice(0, 7)))
            ].sort().reverse();

            return table(
                ['Month', 'Income', 'Expenses', 'Profit'],

                ms.map(m => {
                    const i = sum(db.payments.filter(x => x.date.startsWith(m)));
                    const e = sum(db.expenses.filter(x => x.date.startsWith(m)));

                    return [
                        m,
                        money(i),
                        money(e),
                        money(i - e)
                    ];
                })
            );
        }

        if (page === 'settings') {
            return `
                <p>
                    ${btn('Edit profile and rate', 'prefs', 'main')}
                    ${btn('Download backup', 'backup')}
                    ${btn('Restore backup', 'restore')}
                    ${btn('Load sample data', 'sample')}
                    ${btn('Erase all records', 'erase', 'danger')}
                </p>

                <h2>Profile</h2>

                ${stats([
                    ['Owner', esc(db.settings.owner || 'Not set')],
                    ['Default rate per unit', money(db.settings.rate)]
                ])}
            `;
        }

        const p = P[page];

        const list = db[page].filter(x =>
            Object.values(p.cols)
                .map(f => f(x))
                .join(' ')
                .toLowerCase()
                .includes(query)
        );

        return table(
            [...Object.keys(p.cols), 'Actions'],

            list.map(x => [
                ...Object.values(p.cols).map(f => esc(f(x))),

                btn('Edit', 'edit|' + x.id) +
                btn('Delete', 'del|' + x.id, 'danger')
            ])
        );
    }

    function history() {
        const groups = {};

        db.payments.forEach(p =>
            (groups[p.receipt || p.id] || []).push(p)
        );

        const line = (a, b) => `
            <p>
                <span>${a}</span>
                <b>${b}</b>
            </p>
        `;

        const cards = Object.entries(groups)
            .sort((a, b) =>
                (b[1][0].date + (b[1][0].time || ''))
                    .localeCompare(a[1][0].date + (a[1][0].time || ''))
            )
            .map(([id, g]) => {
                const p = g[0];
                const t = get('tenants', p.tenant);
                const n = p.snap;

                const part = k => sum(g.filter(x => x.type === k));

                if (
                    ![t.name, roomName(t.room), p.method, p.date, p.month]
                        .join(' ')
                        .toLowerCase()
                        .includes(query)
                ) {
                    return '';
                }

                return `
                    <article class="card receipt">
                        <div class="row">
                            <span class="av">
                                ${esc((t.name || '?').charAt(0).toUpperCase())}
                            </span>

                            <div>
                                <b>${esc(t.name)}</b>
                                <small>${esc(roomName(t.room))}</small>
                            </div>

                            <em class="tag">${money(sum(g))}</em>
                        </div>

                        ${line(
                            'Date and time',
                            `${esc(p.date)}, ${esc(p.time || 'not recorded')}`
                        )}

                        ${line('Mode of payment', esc(p.method))}

                        ${line(
                            'Bill month',
                            esc([...new Set(g.map(x => x.month))].join(', '))
                        )}

                        ${line('Rent amount paid', money(part('Rent')))}

                        ${line('Electricity amount paid', money(part('Electricity')))}

                        ${n
                            ? line('Monthly rent', money(n.rent)) +
                              line('Electricity bill', money(n.power)) +
                              (n.units != null
                                  ? line('Meter reading', `${n.prev} to ${n.curr}`) +
                                    line('Units × rate', `${n.units} × ${money(n.rate)}`)
                                  : '') +
                              line('Balance after payment', money(n.balance))
                            : ''
                        }

                        ${p.ref ? line('Reference', esc(p.ref)) : ''}

                        ${btn('Delete entry', 'unpay|' + id, 'danger')}
                    </article>
                `;
            })
            .join('');

        return `
            <div class="cards">
                ${cards || '<p class="empty">No payments yet. Use Billing to take one.</p>'}
            </div>
        `;
    }

    function render() {
        $('#view').innerHTML = body();
    }

    // Bill calculator shown at the time of payment.

    function billing(tenant) {
        const t = get('tenants', tenant);
        const room = get('rooms', t.room);
        const d = $('dialog');

        const field = (label, name, type, value, extra = '') => `
            <label>
                ${label}

                <input
                    name="${name}"
                    type="${type}"
                    value="${esc(value)}"
                    ${type === 'number' ? 'min="0" step="any" inputmode="decimal"' : ''}
                    ${extra}
                >
            </label>
        `;

        d.innerHTML = `
            <form method="dialog">
                <h2>Bill for ${esc(t.name)}</h2>

                ${field('Bill month', 'month', 'month', month(), 'required')}

                <fieldset>
                    <legend>Electricity calculator</legend>

                    ${field('Previous reading', 'prev', 'number', '')}
                    ${field('Current reading', 'curr', 'number', '')}
                    ${field('Rate per unit (₹)', 'rate', 'number', '')}
                </fieldset>

                <div id="result" aria-live="polite"></div>

                ${field('Amount received (₹)', 'paid', 'number', '', 'required')}

                <label>
                    Mode of payment

                    <select name="method">
                        <option>UPI</option>
                        <option>Cash</option>
                        <option>Bank transfer</option>
                    </select>
                </label>

                ${field('Reference (optional)', 'ref', 'text', '')}

                <footer>
                    <button class="btn" value="x" formnovalidate>Cancel</button>
                    <button class="btn main" value="ok">Save payment</button>
                </footer>
            </form>
        `;

        const f = d.querySelector('form');

        let x, touched = false;

        const fill = () => {
            const m = f.month.value;

            const saved = db.electricity.find(
                b => b.tenant === tenant && b.month === m
            );

            const last = db.electricity
                .filter(b =>
                    (b.room || get('tenants', b.tenant).room) === t.room &&
                    b.month < m
                )
                .sort((a, b) => a.month.localeCompare(b.month))
                .pop();

            f.prev.value = saved ? saved.prev : last ? last.curr : '';
            f.curr.value = saved ? saved.curr : '';
            f.rate.value = saved ? saved.rate : room.rate || db.settings.rate;

            for (const n of ['prev', 'curr', 'rate']) {
                f[n].readOnly = !!saved;
            }

            touched = false;

            calc();
        };

        const calc = () => {
            const m = f.month.value;

            const saved = db.electricity.find(
                b => b.tenant === tenant && b.month === m
            );

            const bill_ = db.rent.find(
                b => b.tenant === tenant && b.month === m
            );

            const rent = +(bill_ ? bill_.amount : room.rent) || 0;

            const ready = f.curr.value !== '' &&
                f.prev.value !== '' &&
                +f.curr.value >= +f.prev.value;

            const units = ready
                ? +(f.curr.value - f.prev.value).toFixed(2)
                : null;

            const power = saved
                ? bill('electricity', saved)
                : ready
                    ? Math.round(units * f.rate.value)
                    : 0;

            const rows = dues().filter(
                o => o.tenant === tenant && o.month < m
            );

            const old = sum(rows, 'due');

            const rentDue = Math.max(
                0,
                rent - paid('Rent', { tenant, month: m })
            );

            const powerDue = Math.max(
                0,
                power - paid('Electricity', { tenant, month: m })
            );

            if (rentDue) {
                rows.push({
                    type: 'Rent',
                    month: m,
                    due: rentDue
                });
            }

            if (powerDue) {
                rows.push({
                    type: 'Electricity',
                    month: m,
                    due: powerDue
                });
            }

            const all = old + rentDue + powerDue;

            x = {
                m,
                saved,
                bill_,
                rent,
                power,
                units,
                ready,
                rows,
                all
            };

            $('#result').innerHTML = [
                ['Rent due', rentDue],
                ['Electricity due', powerDue],
                ['Earlier pending', old],
                ['Total', all]
            ].map(([a, v]) => `
                <p>
                    <span>${a}</span>
                    <b>${money(v)}</b>
                </p>
            `).join('');

            if (!touched) {
                f.paid.value = all;
            }
        };

        f.oninput = e => {
            if (e.target.name === 'paid') {
                touched = true;
            } else if (e.target.name === 'month') {
                fill();
            } else if (['prev', 'curr', 'rate'].includes(e.target.name)) {
                calc();
            }
        };

        f.onsubmit = e => {
            if (e.submitter?.value !== 'ok') {
                return;
            }

            const stop = msg => {
                e.preventDefault();
                alert(msg);
            };

            if (!x.saved && f.curr.value !== '' && !x.ready) {
                return stop('Check the meter readings. Current cannot be lower than previous.');
            }

            let left = +f.paid.value;

            if (!(left > 0) || left > x.all) {
                return stop(`Enter an amount from ₹1 to ${money(x.all)}.`);
            }

            const id = () => crypto.randomUUID();

            if (!x.bill_) {
                db.rent.push({
                    id: id(),
                    tenant,
                    month: x.m,
                    amount: x.rent
                });
            }

            if (!x.saved && x.ready) {
                db.electricity.push({
                    id: id(),
                    tenant,
                    room: t.room,
                    month: x.m,
                    prev: +f.prev.value,
                    curr: +f.curr.value,
                    rate: +f.rate.value
                });
            }

            const now = new Date();
            const receipt = id();

            const base = {
                receipt,
                tenant,
                date: today(),
                time: now.toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit'
                }),
                method: f.method.value,
                ref: f.ref.value
            };

            const snap = {
                rent: x.rent,
                power: x.power,
                units: x.units,
                prev: +f.prev.value,
                curr: +f.curr.value,
                rate: +f.rate.value,
                balance: x.all - left
            };

            x.rows.forEach((o, i) => {
                const amount = Math.min(left, o.due);

                if (amount > 0) {
                    db.payments.push({
                        id: id(),
                        ...base,
                        type: o.type,
                        month: o.month,
                        amount,
                        ...(left === +f.paid.value ? { snap } : {})
                    });

                    left -= amount;
                }
            });

            save();
        };

        fill();
        d.showModal();
    }

    function form(title, fields, values, done) {
        const d = $('dialog');

        d.innerHTML = `
            <form method="dialog">
                <h2>${title}</h2>

                ${fields.map(([k, l, type = 'text', optional]) => {
                    const v = values[k] ?? '';
                    const req = optional ? '' : 'required';

                    return `
                        <label>
                            ${l}

                            ${
                                typeof type === 'function'
                                    ? `
                                        <select name="${k}" ${req}>
                                            ${type().map(([o, n]) => `
                                                <option
                                                    value="${esc(o)}"
                                                    ${o === v ? 'selected' : ''}
                                                >
                                                    ${esc(n)}
                                                </option>
                                            `).join('')}
                                        </select>
                                    `
                                    : `
                                        <input
                                            name="${k}"
                                            type="${type}"
                                            value="${esc(v)}"
                                            ${type === 'number' ? 'min="0" step="any"' : ''}
                                            ${req}
                                        >
                                    `
                            }
                        </label>
                    `;
                }).join('')}

                <footer>
                    <button class="btn" value="x" formnovalidate>Cancel</button>
                    <button class="btn main" value="ok">Save</button>
                </footer>
            </form>
        `;

        d.querySelector('form').onsubmit = e => {
            if (e.submitter.value !== 'ok') {
                return;
            }

            const data = Object.fromEntries(new FormData(e.target));
            const err = done(data);

            if (err) {
                e.preventDefault();
                alert(err);
            }
        };

        d.showModal();
    }

    function edit(c, x = {}, preset = {}) {
        const missing = P[c].f.find(
            f => typeof f[2] === 'function' && !f[2]().length
        );

        if (missing) {
            return alert(`Add a ${missing[1].toLowerCase()} first.`);
        }

        form(
            `${x.id ? 'Edit' : 'Add'} ${P[c].t.toLowerCase()}`,

            P[c].f,

            {
                month: month(),
                date: today(),
                joined: today(),
                rate: db.settings.rate,
                ...preset,
                ...x
            },

            data => {
                const others = db[c].filter(o => o.id !== x.id);

                if (
                    c === 'rooms' &&
                    others.some(o => o.number === data.number && o.property === data.property)
                ) {
                    return 'That room already exists.';
                }

                if (
                    c === 'tenants' &&
                    data.status === 'Active' &&
                    others.some(o => o.room === data.room && o.status !== 'Left')
                ) {
                    return 'That room is already occupied.';
                }

                if (
                    P[c].bill &&
                    others.some(o => o.tenant === data.tenant && o.month === data.month)
                ) {
                    return 'A bill already exists for that month.';
                }

                if (c === 'electricity' && +data.curr < +data.prev) {
                    return 'Current reading is lower than previous.';
                }

                if (x.id) {
                    Object.assign(x, data);
                } else {
                    db[c].push({
                        id: crypto.randomUUID(),
                        ...data
                    });
                }

                save();
            }
        );
    }

    const used = id => Object.values(db).some(
        a => Array.isArray(a) &&
            a.some(r => [r.property, r.room, r.tenant].includes(id))
    );

    const actions = {
        add: () => edit(page),

        bill: id => billing(id),

        bedit: (c, id) => edit(c, get(c, id)),

        bdel: (c, id) => {
            if (confirm('Delete this bill?')) {
                db[c] = db[c].filter(x => x.id !== id);
                save();
            }
        },

        unpay: id => {
            if (confirm('Delete this payment? The amount becomes due again.')) {
                db.payments = db.payments.filter(
                    p => (p.receipt || p.id) !== id
                );

                save();
            }
        },

        edit: id => edit(page, get(page, id)),

        del: id => {
            if (used(id)) {
                return alert('Other records depend on this. Remove those first, or mark the tenant as Left.');
            }

            if (confirm('Delete this record?')) {
                db[page] = db[page].filter(x => x.id !== id);
                save();
            }
        },

        generate: () => {
            let n = 0;

            db.tenants
                .filter(t => t.status !== 'Left')
                .forEach(t => {
                    if (!db.rent.some(r => r.tenant === t.id && r.month === month())) {
                        db.rent.push({
                            id: crypto.randomUUID(),
                            tenant: t.id,
                            month: month(),
                            amount: get('rooms', t.room).rent
                        });

                        n++;
                    }
                });

            save();

            alert(`${n} rent bills created.`);
        },

        prefs: () => form(
            'Settings',

            [
                ['owner', 'Owner name'],
                ['rate', 'Default rate per unit (₹)', 'number']
            ],

            db.settings,

            d => {
                db.settings = d;
                save();
            }
        ),

        backup: () => {
            const a = document.createElement('a');

            a.href = URL.createObjectURL(
                new Blob(
                    [JSON.stringify(db)],
                    { type: 'application/json' }
                )
            );

            a.download = `rentbook-${today()}.json`;
            a.click();
        },

        restore: () => {
            const i = Object.assign(
                document.createElement('input'),
                {
                    type: 'file',
                    accept: '.json'
                }
            );

            i.onchange = async () => {
                try {
                    const d = JSON.parse(await i.files[0].text());

                    if (!Object.keys(blank).every(
                        k => k === 'settings' ? d[k] : Array.isArray(d[k])
                    )) {
                        throw 0;
                    }

                    if (confirm('Replace current records with this backup?')) {
                        db = d;
                        save();
                    }
                } catch {
                    alert('That is not a RentBook backup file.');
                }
            };

            i.click();
        },

        sample: () => {
            if (db.properties.length) {
                return alert('Erase existing records first.');
            }

            db = {
                ...db,

                properties: [
                    {
                        id: 'p1',
                        name: 'Green House',
                        city: 'Faridabad'
                    }
                ],

                rooms: [
                    {
                        id: 'r1',
                        property: 'p1',
                        number: '101',
                        rent: 6000,
                        rate: 8
                    },
                    {
                        id: 'r2',
                        property: 'p1',
                        number: '102',
                        rent: 5500,
                        rate: 8
                    }
                ],

                tenants: [
                    {
                        id: 't1',
                        name: 'Sample Tenant',
                        phone: '0000000000',
                        room: 'r1',
                        joined: today(),
                        status: 'Active'
                    }
                ],

                rent: [
                    {
                        id: 'b1',
                        tenant: 't1',
                        month: month(),
                        amount: 6000
                    }
                ]
            };

            save();
        },

        erase: () => {
            if (confirm('Erase every record? This cannot be undone.')) {
                db = structuredClone(blank);
                save();
            }
        },

        theme: () => {
            const r = document.documentElement;
            const t = r.dataset.theme === 'dark' ? 'light' : 'dark';

            r.dataset.theme = t;

            localStorage.setItem('rentbook_theme', t);
        },

        logout: () => {
            localStorage.removeItem('rentbook_session');
            location.replace('login.html');
        },

        menu: () => document.body.classList.toggle('open')
    };

    document.documentElement.dataset.theme =
        localStorage.getItem('rentbook_theme') || 'light';

    const ico = k => `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="${{
                index: 'M3 11l9-8 9 8M5 10v11h14V10',
                more: 'M4 7h16M4 12h16M4 17h16',
                properties: 'M4 21V5l8-2v18M12 9h8v12H3',
                rooms: 'M6 21V3h12v18M3 21h18M15 12h.01',
                tenants: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
                rent: 'M7 4h11M7 9h11M15 4c0 7-5 7-8 7l8 9',
                electricity: 'M13 2L4 14h7l-1 8 9-12h-7z',
                payments: 'M3 6h18v12H3zM3 10h18',
                expenses: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
                reports: 'M5 21V11M12 21V3M19 21v-7',
                settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4'
            }[k]}"/>
        </svg>
    `;

    const nav = {
        index: 'Dashboard',
        rent: 'Billing',
        payments: 'History',
        properties: 'Properties',
        rooms: 'Rooms',
        tenants: 'Tenants',
        expenses: 'Expenses',
        reports: 'Reports',
        settings: 'Settings'
    };

    const link = (k, v) => `
        <a href="${k}.html" ${k === page ? 'aria-current="page"' : ''}>
            ${ico(k)}
            ${v}
        </a>
    `;

    document.body.innerHTML = `
        <aside>
            <b>RentBook</b>

            ${Object.entries(nav).map(([k, v]) => link(k, v)).join('')}

            <div class="foot">
                ${btn('Theme', 'theme')}
                ${btn('Log out', 'logout')}
            </div>
        </aside>

        <nav class="tabs">
            ${['index', 'tenants', 'rent', 'payments']
                .map(k => link(k, k === 'index' ? 'Home' : nav[k]))
                .join('')}

            <button data-act="menu">
                ${ico('more')}
                More
            </button>
        </nav>

        <main>
            <header>
                <button class="btn menu" data-act="menu" aria-label="Menu">
                    &#9776;
                </button>

                <h1>${nav[page]}</h1>

                ${P[page] && page !== 'rent'
                    ? '<input type="search" placeholder="Search" aria-label="Search">'
                    : ''
                }

                ${page === 'rent'
                    ? btn('Create this month’s bills', 'generate')
                    : ''
                }

                ${P[page] && !['rent', 'payments'].includes(page)
                    ? btn('Add new', 'add', 'main')
                    : ''
                }
            </header>

            <div id="view"></div>
        </main>

        <dialog></dialog>
    `;

    document.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');

        if (b) {
            const [a, ...args] = b.dataset.act.split('|');
            actions[a](...args);
        } else if (!e.target.closest('aside')) {
            document.body.classList.remove('open');
        }
    });

    $('input[type=search]')?.addEventListener('input', e => {
        query = e.target.value.toLowerCase();
        render();
    });

    addEventListener('storage', () => {
        db = load();
        render();
    });

    render();
})();