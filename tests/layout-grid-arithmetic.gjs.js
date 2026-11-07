// Run from the repository root: gjs -m tests/layout-grid-arithmetic.gjs.js
import Gio from 'gi://Gio';
import {LayoutManager} from './load-layout-manager.gjs.js';

function assertSameNumbers(actual, expected, description) {
    const identical = actual.length === expected.length &&
        actual.every((value, index) => Object.is(value, expected[index]));

    if (!identical)
        throw new Error(`${description}: ${actual} differs from ${expected}`);

}

// Preserve the pre-extraction formulas as the comparison oracle. Object.is
// checks NaN and infinity too: this migration must not repair edge cases.
function originalDimensions(width, height, desiredWidth, desiredHeight,
    spacing) {
    const columns = Math.floor(width / (desiredWidth + 4 * spacing));
    const rows = Math.floor(height / (desiredHeight + 4 * spacing));
    return [columns, rows, Math.floor(width / columns),
        Math.floor(height / rows)];
}

const layoutManager = Object.create(LayoutManager.prototype);
const [, gridSourceBytes] = Gio.File.new_for_path('app/desktopGrid.js')
    .load_contents(null);
const gridSource = new TextDecoder().decode(gridSourceBytes);
const extractGridMethod = methodName => {
    const start = gridSource.indexOf(`    ${methodName}(`);
    const end = gridSource.indexOf('\n    }', start) + '\n    }'.length;
    return gridSource.slice(start, end);
};

const gridMethods = new Function(`return ({
    ${extractGridMethod('_createGrids')},
    ${extractGridMethod('_getColumnRowFromLocal')},
    ${extractGridMethod('_getLocalCoordinatesForGrid')}
});`)();

let comparisonCount = 0;

for (const [width, height] of [
    [1920, 1080], [1365, 767], [801.5, 600.5], [1, 1], [0, 0],
]) {
    for (const [desiredWidth, desiredHeight, spacing] of [
        [64, 80, 2], [96, 120, 3], [5000, 5000, 4], [0, 0, 0],
    ]) {
        const dimensions = layoutManager.calculateGridDimensions({
            width, height, desiredCellWidth: desiredWidth,
            desiredCellHeight: desiredHeight, spacing, scaleDivisor: 1,
            marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
        });

        assertSameNumbers([
            dimensions.columnCount, dimensions.rowCount,
            dimensions.cellWidth, dimensions.cellHeight,
        ], originalDimensions(Math.floor(width), Math.floor(height),
            desiredWidth, desiredHeight, spacing), 'Grid dimensions');
        comparisonCount++;

        for (const [localX, localY] of [
            [-20, -10], [0, 0], [30.5, 40.5], [width, height],
            [width + 100, height + 100],
        ]) {
            const expectedColumn = Math.max(Math.min(
                Math.floor(localX / dimensions.cellWidth),
                dimensions.columnCount - 1), 0);

            const expectedRow = Math.max(Math.min(
                Math.floor(localY / dimensions.cellHeight),
                dimensions.rowCount - 1), 0);

            assertSameNumbers(layoutManager.getCellAtPosition(
                localX, localY, dimensions
            ), [expectedColumn, expectedRow], 'Cell lookup');
            comparisonCount++;
        }

        for (const [column, row] of [[0, 0], [1, 2], [-1, -1], [8, 5]]) {
            assertSameNumbers(layoutManager.getCellLocalPosition(column, row,
                {width, height, ...dimensions}), [
                Math.floor(
                    Math.floor(width) * column / dimensions.columnCount),
                Math.floor(
                    Math.floor(height) * row / dimensions.rowCount),
            ], 'Cell origin');
            comparisonCount++;
        }
    }
}

// Exercise DesktopGrid's real delegates, including its unchanged scaling and
// margin conversion, without constructing any GTK windows or actors.
for (const scale of [1, 1.25, 2]) {
    const desktopGrid = {
        ...gridMethods,
        _desktopManager: {layoutManager},
        _width: 1365, _height: 767, _sizer: scale,
        _marginTop: 11, _marginBottom: 21,
        _marginLeft: 13, _marginRight: 23,
        Prefs: {DesiredWidth: 64, DesiredHeight: 80},
        elementSpacing: 2,
    };

    const calculatedGrid = layoutManager.calculateGridDimensions({
        width: 1365, height: 767, scaleDivisor: scale,
        marginTop: 11, marginBottom: 21, marginLeft: 13, marginRight: 23,
        desiredCellWidth: 64, desiredCellHeight: 80, spacing: 2,
    });

    assertSameNumbers([
        calculatedGrid.width, calculatedGrid.height,
        calculatedGrid.marginTop, calculatedGrid.marginBottom,
        calculatedGrid.marginLeft, calculatedGrid.marginRight,
    ], [1365, 767, 11, 21, 13, 23].map(value => Math.floor(value / scale)),
    'LayoutManager scaling and margins');

    desktopGrid._createGrids();
    const scaledWidth = Math.floor(1365 / scale);
    const scaledHeight = Math.floor(767 / scale);

    assertSameNumbers([
        desktopGrid._maxColumns, desktopGrid._maxRows,
        desktopGrid._elementWidth, desktopGrid._elementHeight,
    ], originalDimensions(scaledWidth, scaledHeight, 64, 80, 2),
    'DesktopGrid dimensions delegate');
    assertSameNumbers([
        desktopGrid._marginTop, desktopGrid._marginBottom,
        desktopGrid._marginLeft, desktopGrid._marginRight,
    ], [11, 21, 13, 23].map(margin => Math.floor(margin / scale)),
    'Unchanged margin scaling');
    assertSameNumbers(desktopGrid._getColumnRowFromLocal(-1, 9999),
        [0, desktopGrid._maxRows - 1], 'DesktopGrid lookup delegate');
    assertSameNumbers(desktopGrid._getLocalCoordinatesForGrid(3, 2), [
        Math.floor(scaledWidth * 3 / desktopGrid._maxColumns),
        Math.floor(scaledHeight * 2 / desktopGrid._maxRows),
    ], 'DesktopGrid origin delegate');
}
print(`${comparisonCount} arithmetic comparisons and grid delegates passed`);
