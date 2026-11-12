// Run: gjs -m tests/layout-webcola-input.gjs.js
import {LayoutManager} from './load-layout-manager.gjs.js';
import {WebCola} from '../dependencies/webcola.js';

function assert(condition, message) {

    if (!condition)
        throw new Error(message);

}

const manager = Object.create(LayoutManager.prototype);
manager._gridGeometries = new Map([[0, {cellWidth: 120, cellHeight: 100}]]);
const desktop = {
    index: 0, monitorIndex: 2, elementSpacing: 2,
    normalizedWidth: 600, normalizedHeight: 400,
    coordinatesGlobalToLocal: (x, y) => [x + 500, y - 200],
};
const sourceLayout = {
    monitors: {m0: {usableWidth: 1000, usableHeight: 700}},
    placements: {icons: {
        tl: {monitor: 'm0', x: 10, y: 12},
        tr: {monitor: 'm0', x: 874, y: 10},
        bl: {monitor: 'm0', x: 10, y: 594},
        br: {monitor: 'm0', x: 874, y: 594},
        a: {monitor: 'm0', x: 320, y: 300},
        b: {monitor: 'm0', x: 450, y: 300},
        elsewhere: {monitor: 'm1', x: 10, y: 10},
    }},
};
const files = Object.entries(sourceLayout.placements.icons).map(
    ([uri, position]) => ({uri, _monitorIndex: 2,
        savedCoordinates: [position.x * 0.6 - 500,
            position.y * 400 / 700 + 200]})
);
files.push({uri: 'new', _monitorIndex: 2, savedCoordinates: [0, 0]});
const originalState = JSON.stringify({sourceLayout, files});

for (const freePositionIcons of [true, false]) {
    const input = manager._createWebColaInput(
        files, sourceLayout, 'm0', desktop, {freePositionIcons}
    );
    const expectedWidth = freePositionIcons ? 116 : 120;
    const expectedHeight = freePositionIcons ? 96 : 100;
    assert(input.iconCount === 6 && input.nodes.length === 8,
        'Unknown or other-surface icons entered the solver');
    assert(input.nodes[0].x === 6 + expectedWidth / 2 &&
        Math.abs(input.nodes[0].y - (12 * 400 / 700 + expectedHeight / 2)) < 1e-9,
        'Global affine positions were not converted to local centres');
    assert(input.nodes[0].width === expectedWidth &&
        input.nodes[0].height === expectedHeight,
        'Freeform and grid footprints were mixed');
    assert(input.links.length === 1 && input.links[0].length === 130 &&
        input.nodes[input.links[0].source].id === 'a' &&
        input.nodes[input.links[0].target].id === 'b',
        'Source neighbours, pixel distances or pair deduplication changed');
    assert(input.constraints.length === 4 * input.iconCount,
        'Every rectangle must have all four bounds');
    assert(input.constraints[0].left === input.iconCount &&
        input.constraints[0].equality &&
        input.constraints[0].gap === expectedWidth / 2 + 10,
        'Left edge gap was not encoded relative to the boundary guide');
    assert(JSON.stringify({sourceLayout, files}) === originalState,
        'Input preparation changed profile or live icon state');

    // The exact prepared shape must work with unmodified WebCoLa.
    const {nodes, links, constraints, settings} = input;
    new WebCola.Layout().nodes(nodes).links(links)
        .linkDistance(link => link.length)
        .constraints(constraints).avoidOverlaps(true)
        .handleDisconnected(false).size([settings.width, settings.height])
        .start(0, 0, settings.maximumIterations, 0, false, false);
    const rectangles = nodes.slice(0, input.iconCount).map(node => ({
        x: node.x - node.width / 2, y: node.y - node.height / 2,
        width: node.width, height: node.height,
    }));
    for (const [index, rectangle] of rectangles.entries()) {
        assert(Number.isFinite(rectangle.x) && Number.isFinite(rectangle.y) &&
            rectangle.x >= -0.05 && rectangle.y >= -0.05 &&
            rectangle.x + rectangle.width <= settings.width + 0.05 &&
            rectangle.y + rectangle.height <= settings.height + 0.05,
            'Prepared bounds did not constrain the complete rectangle');
        for (const other of rectangles.slice(0, index)) {
            assert(rectangle.x + rectangle.width <= other.x + 0.05 ||
                other.x + other.width <= rectangle.x + 0.05 ||
                rectangle.y + rectangle.height <= other.y + 0.05 ||
                other.y + other.height <= rectangle.y + 0.05,
                'Prepared rectangles overlap after solving');
        }
    }
    assert(Math.abs(rectangles[0].x - 10) < 0.05 &&
        Math.abs(rectangles[0].y - 12) < 0.05,
        'Source top-left edge attachment was not preserved');
}
print('WebCoLa input, footprints, neighbours, bounds and source memory passed');
