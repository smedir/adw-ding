// Run from the repository root: gjs -m tests/layout-manager.gjs.js
import {LayoutManager} from '../app/layoutManager.js';

function assert(condition, message) {

    if (!condition)
        throw new Error(message);

}

const layoutManager = new LayoutManager();
const monitorGeometry = (monitorIndex, width = 1920) => ({
    monitorIndex, width, height: 1080, zoom: 1, scaleFactor: 1,
});

const displayPortMonitor = {
    connector: 'DP-1', vendor: 'Dell', product: 'Display', serial: '123',
};

const hdmiMonitor = {
    connector: 'HDMI-1', vendor: 'Dell', product: 'Display', serial: '456',
};

layoutManager.setNamespace('file:///desktop-A');
layoutManager.updateSnapshot([monitorGeometry(0)], {
    0: [displayPortMonitor, hdmiMonitor],
});
const mirroredProfile = layoutManager.profile;

layoutManager.updateSnapshot([
    {...monitorGeometry(7), x: -1920, y: 30, primaryMonitor: 7,
        marginLeft: 40, marginRight: 10, marginTop: 20, marginBottom: 50},
], {7: [hdmiMonitor, displayPortMonitor]});
const reorderedMirroredProfile = layoutManager.profile;

assert(reorderedMirroredProfile.key === mirroredProfile.key,
    'Member order, index, origins, margins, or primary affected key');
assert(reorderedMirroredProfile.monitors[0].monitorIndex === 7,
    'Live monitor index was changed');
assert(reorderedMirroredProfile.monitors[0].members[0].connector === 'HDMI-1',
    'Live physical member order was changed');

layoutManager.updateSnapshot([
    monitorGeometry(0), monitorGeometry(1, 2560),
], {0: [displayPortMonitor], 1: [hdmiMonitor]});
const extendedProfile = layoutManager.profile;

layoutManager.updateSnapshot([
    {...monitorGeometry(8, 2560), x: 0, primaryMonitor: 8},
    {...monitorGeometry(3), x: 2560, primaryMonitor: 8},
], {3: [displayPortMonitor], 8: [hdmiMonitor]});
const reorderedExtendedProfile = layoutManager.profile;

assert(reorderedExtendedProfile.key === extendedProfile.key,
    'Logical enumeration or spatial order affected key');
assert(reorderedExtendedProfile.monitors[0].monitorIndex === 8,
    'Live logical monitor order was changed');
assert(extendedProfile.key !== mirroredProfile.key,
    'Extended and mirrored configurations share a key');

layoutManager.updateSnapshot([
    monitorGeometry(0), monitorGeometry(1),
], {0: [displayPortMonitor], 1: [hdmiMonitor]});
const equalSizeExtendedProfile = layoutManager.profile;

assert(equalSizeExtendedProfile.key !== mirroredProfile.key,
    'Grouping is lost when extended monitors have identical dimensions');

layoutManager.updateSnapshot([monitorGeometry(0, 1280)],
    {0: [displayPortMonitor, hdmiMonitor]});
const resizedProfile = layoutManager.profile;

assert(resizedProfile.key !== mirroredProfile.key,
    'Resolution change did not change key');

layoutManager.updateSnapshot([
    {...monitorGeometry(0), height: 1200},
], {0: [displayPortMonitor, hdmiMonitor]});
const tallerProfile = layoutManager.profile;

assert(tallerProfile.key !== mirroredProfile.key,
    'Height change did not change key');

const specificationFields = ['connector', 'vendor', 'product', 'serial'];

for (const specificationField of specificationFields) {
    layoutManager.updateSnapshot([
        monitorGeometry(0),
    ], {0: [
        {...displayPortMonitor, [specificationField]: 'changed'}, hdmiMonitor,
    ]});
    const changedSpecificationProfile = layoutManager.profile;

    assert(changedSpecificationProfile.key !== mirroredProfile.key,
        `${specificationField} change did not change key`);
}

layoutManager.updateSnapshot([
    {...monitorGeometry(0, 3840), height: 2160, zoom: 2, scaleFactor: 2},
], {0: [displayPortMonitor, hdmiMonitor]});
const scaledProfile = layoutManager.profile;

assert(scaledProfile.key === mirroredProfile.key,
    'DesktopGrid logical conversion changed');

layoutManager.updateSnapshot([
    {...monitorGeometry(0), zoom: 2},
], {0: [displayPortMonitor, hdmiMonitor]});
const logicalScaleProfile = layoutManager.profile;

assert(logicalScaleProfile.key === mirroredProfile.key,
    'Already logical dimensions were divided by zoom');

layoutManager.setNamespace('file:///desktop-B');
assert(layoutManager.profile.key !== mirroredProfile.key,
    'Namespace change left a stale key');
assert(mirroredProfile.namespace === 'file:///desktop-A',
    'Old profile was mutated');
layoutManager.setNamespace('file:///desktop-A');
assert(layoutManager.profile.key === mirroredProfile.key,
    'Namespace reversal did not restore key');
assert(Object.isFrozen(mirroredProfile.monitors[0].members[0]),
    'Profile specifications are mutable');
assert(!Object.isFrozen(displayPortMonitor), 'Input object was frozen');

layoutManager.updateSnapshot([
    monitorGeometry(0),
], {0: [{}]});
const missingSpecificationProfile = layoutManager.profile;

layoutManager.updateSnapshot([
    monitorGeometry(0),
], {0: [{connector: '', vendor: '', product: '', serial: ''}]});
const emptySpecificationProfile = layoutManager.profile;

assert(missingSpecificationProfile.key === emptySpecificationProfile.key,
    'Missing specification fields were not normalized to empty strings');
layoutManager.updateSnapshot([], {});
assert(layoutManager.profile.monitors.length === 0,
    'Empty snapshot failed');

const previousProfile = layoutManager.profile;
let invalidDimensionsReported = false;

try {
    layoutManager.updateSnapshot([monitorGeometry(0), monitorGeometry(1, 0)],
        {});
} catch (error) {
    invalidDimensionsReported =
        error.message === 'Invalid logical monitor dimensions';
}

assert(invalidDimensionsReported, 'Invalid dimensions were not reported');
assert(layoutManager.profile === previousProfile,
    'Invalid snapshot replaced valid profile');
print('Deterministic profile keys, grouping, scaling, and namespaces passed');
