// Low-resolution isometric sprites, drawn on a fixed pixel grid.
function drawSprite(canvas, type, accent) {
    const ctx = canvas.getContext('2d');
    const ink = '#141d38';
    function poly(points, fill, stroke) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }
    }
    function line(points, color, width = 1) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
    }
    function slab(x, y, w, d, h, c) {
        const a = [x, y],
            b = [x + w, y - w / 2],
            e = [x - d, y - d / 2],
            f = [x + w - d, y - (w + d) / 2];
        poly([a, b, [b[0], b[1] + h], [x, y + h]], c[1], ink);
        poly([a, e, [e[0], e[1] + h], [x, y + h]], c[2], ink);
        poly([a, b, f, e], c[0], ink);
    }
    ctx.clearRect(0, 0, 180, 156);
    const ai = type === 'ai',
        custom = !!accent && type !== 'ai' && type !== 'systems',
        col = custom ? accent : ai ? '#bb91ec' : '#65d8cb';
    for (let i = 0; i < 24; i++) {
        const x = (i * 67 + 13) % 176,
            y = (i * 47 + 5) % 145;
        ctx.fillStyle = i % 3 === 0 ? col : '#68758f';
        ctx.fillRect(x, y, i % 4 === 0 ? 2 : 1, 1);
        if (i % 8 === 0) {
            ctx.fillRect(x - 2, y, 5, 1);
            ctx.fillRect(x, y - 2, 1, 5);
        }
    }
    for (const [x, y, dx] of [
        [52, 109, -1],
        [114, 116, 1],
        [90, 136, -1],
        [120, 89, 1],
    ]) {
        line(
            [
                [x, y],
                [x + 14 * dx, y + 7],
                [x + 26 * dx, y + 1],
                [x + 36 * dx, y + 6],
            ],
            col,
        );
        ctx.fillStyle = col;
        ctx.fillRect(x + 36 * dx - 1, y + 5, 3, 3);
    }
    if (!ai) {
        slab(87, 126, 51, 45, 5, ['#52b2ac', '#286a79', '#347a88']);
        for (let i = 0; i < 3; i++) {
            const y = 104 - i * 23;
            slab(87, y, 42, 37, 17, ['#a8eee0', '#307887', '#4b999f']);
            line(
                [
                    [52, y - 15],
                    [84, y + 1],
                ],
                '#c4fff0',
                2,
            );
            for (let j = 0; j < 4; j++) {
                line(
                    [
                        [54 + j * 4, y - 9 + j * 2],
                        [54 + j * 4, y - 5 + j * 2],
                    ],
                    ink,
                    2,
                );
            }
            for (let j = 0; j < 3; j++)
                line(
                    [
                        [99 + j * 7, y - 2 - j * 3.5],
                        [102 + j * 7, y - 3.5 - j * 3.5],
                    ],
                    j === 1 ? '#b9f89e' : '#80ece2',
                    2,
                );
            line(
                [
                    [91, y + 9],
                    [122, y - 6],
                ],
                '#214e69',
                2,
            );
        }
        poly(
            [
                [69, 40],
                [91, 29],
                [111, 39],
                [89, 50],
            ],
            '#68c1bf',
            ink,
        );
        line(
            [
                [75, 40],
                [89, 46],
                [104, 39],
            ],
            '#dbfff3',
            2,
        );
    } else {
        slab(89, 123, 50, 47, 7, ['#a789cc', '#6f5495', '#8163aa']);
        for (let j = 0; j < 7; j++) {
            line(
                [
                    [46 + j * 6, 104 + j * 3],
                    [40 + j * 6, 107 + j * 3],
                ],
                '#dfc0ef',
                3,
            );
            line(
                [
                    [96 + j * 6, 124 - j * 3],
                    [102 + j * 6, 127 - j * 3],
                ],
                '#dfc0ef',
                3,
            );
        }
        slab(89, 114, 38, 36, 6, ['#dab6ed', '#765693', '#976baa']);
        const nodes = [
            [88, 17],
            [62, 29],
            [107, 28],
            [45, 49],
            [76, 46],
            [97, 51],
            [123, 45],
            [135, 65],
            [109, 73],
            [80, 68],
            [53, 69],
            [61, 87],
            [87, 98],
            [110, 91],
        ];
        poly(
            [nodes[0], nodes[2], nodes[6], nodes[7], nodes[13], nodes[12], nodes[11], nodes[10], nodes[3], nodes[1]],
            '#665185',
            ink,
        );
        const facets = [
            [0, 1, 4],
            [0, 4, 2],
            [2, 4, 5],
            [2, 5, 6],
            [6, 5, 8],
            [6, 8, 7],
            [7, 8, 13],
            [8, 12, 13],
            [9, 8, 12],
            [5, 9, 8],
            [4, 9, 5],
            [1, 3, 4],
            [3, 10, 4],
            [10, 9, 4],
            [10, 11, 9],
            [11, 12, 9],
        ];
        const colors = ['#ad86c6', '#cda4de', '#ba90d2', '#9576b6', '#a181c1', '#80639e'];
        facets.forEach((f, i) =>
            poly(
                f.map((n) => nodes[n]),
                colors[i % colors.length],
                '#624d82',
            ),
        );
        nodes.forEach(([x, y], i) => {
            ctx.fillStyle = ink;
            ctx.fillRect(x - 3, y - 3, 7, 7);
            ctx.fillStyle = i % 3 === 0 ? '#eaffac' : '#edd2ff';
            ctx.fillRect(x - 2, y - 2, 4, 4);
        });
    }
    if (custom) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 180, 156);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }
}
