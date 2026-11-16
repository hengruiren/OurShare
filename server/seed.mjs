import { equalSplit, fmt, obligationsForPurchase, sharesFromSplits } from '../src/logic.ts';

export const DEMO_PASSWORD = 'OurShareDemo2026!';
const COLORS = ['#1f6f5c', '#c4622d', '#4b55c4'];

function seedRecord(id, kind, title, category, amount, payerId, date, splitMode, splits) {
    return {
        id,
        kind,
        title,
        category,
        amount,
        payerId,
        date,
        splitMode,
        splits,
        shares: kind === 'item' ? sharesFromSplits(splits, amount) : {},
        status: 'owned',
        history: [{ date, text: `Added by ${payerId === 'm1' ? 'Alex' : payerId === 'm2' ? 'Jordan' : 'Sam'}, who paid ${fmt(amount)}` }],
    };
}
export function seedState() {
    const members = [
        { id: 'm1', name: 'Alex', email: 'alex@example.com', color: COLORS[0] },
        { id: 'm2', name: 'Jordan', email: 'jordan@example.com', color: COLORS[1] },
        { id: 'm3', name: 'Sam', email: 'sam@example.com', color: COLORS[2] },
    ];
    const all = ['m1', 'm2', 'm3'];
    const records = [
        seedRecord('r1', 'item', 'Sofa', 'Furniture', 45000, 'm1', '2026-08-22', 'equal', equalSplit(45000, all)),
        seedRecord('r2', 'item', 'Dining table', 'Furniture', 20000, 'm3', '2026-08-24', 'equal', { m1: 10000, m3: 10000 }),
        seedRecord('r3', 'item', 'Microwave', 'Appliance', 9000, 'm2', '2026-08-25', 'equal', { m1: 4500, m2: 4500 }),
        seedRecord('r4', 'item', 'Vacuum cleaner', 'Appliance', 12000, 'm2', '2026-09-03', 'percent', { m1: 3000, m2: 6000, m3: 3000 }),
        seedRecord('r5', 'expense', 'Cleaning supplies', 'Cleaning', 2745, 'm3', '2026-11-02', 'equal', equalSplit(2745, all)),
        seedRecord('r6', 'expense', 'Internet – November', 'Utilities', 6000, 'm1', '2026-11-05', 'equal', equalSplit(6000, all)),
    ];
    const status = {
        'r1:m2': 'confirmed',
        'r1:m3': 'sent',
        'r2:m1': 'confirmed',
        'r3:m1': 'unpaid',
        'r4:m1': 'confirmed',
        'r4:m3': 'unpaid',
        'r5:m1': 'unpaid',
        'r5:m2': 'confirmed',
        'r6:m2': 'unpaid',
        'r6:m3': 'sent',
    };
    const obligations = records.flatMap((r) => obligationsForPurchase(r).map((p) => ({
        id: `o-${r.id}-${p.fromId}`,
        ...p,
        recordId: r.id,
        source: 'purchase',
        reason: r.title,
        status: status[`${r.id}:${p.fromId}`] ?? 'unpaid',
        createdAt: r.date,
    })));
    return {
        household: { name: 'Apt 4B', inviteCode: 'APT4B-7Q2', invites: [] },
        members,
        currentUserId: null,
        pendingAccount: null,
        records,
        obligations,
        transfers: [],
        activity: [
            { id: 'a3', date: '2026-11-05', text: 'Alex added Internet – November ($60.00)' },
            { id: 'a2', date: '2026-11-02', text: 'Sam added Cleaning supplies ($27.45)' },
            { id: 'a1', date: '2026-09-03', text: 'Jordan added Vacuum cleaner ($120.00)' },
        ],
    };
}
