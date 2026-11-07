// Standalone monitor snapshots and deterministic layout profile keys.
// No GI, renderer, disk-storage, or icon-placement dependencies.
export class LayoutManager {
    constructor() {
        this.profile = null;
        this.namespace = null;
        this.profiles = new Map();
        this.activeProfileKey = null;
    }

    setNamespace(desktopNamespace) {
        this.namespace = desktopNamespace;

        if (this.profile) {
            const profileKey = this._createProfileKey(
                desktopNamespace, this.profile.monitors
            );

            this.profile = Object.freeze({
                ...this.profile,
                namespace: desktopNamespace,
                key: profileKey,
            });

            this._registerCurrentProfile();
        }

    }

    updateMonitorConfiguration(desktopList, monitorMembers) {
        const logicalMonitors = desktopList.map(monitorGeometry => {
            // Preserve DesktopGrid's conversion to logical dimensions.
            // Margins are excluded from these monitor-local bounds.
            const geometryDivisor = monitorGeometry.scaleFactor === 1
                ? 1 : monitorGeometry.zoom;

            const logicalWidth =
                Math.floor(monitorGeometry.width / geometryDivisor);

            const logicalHeight =
                Math.floor(monitorGeometry.height / geometryDivisor);

            if (!Number.isFinite(logicalWidth) ||
                !Number.isFinite(logicalHeight) ||
                logicalWidth <= 0 || logicalHeight <= 0)
                throw new Error('Invalid logical monitor dimensions');

            // monitorMembers = {
            //     0: [
            //         {connector: 'DP-1', vendor: '...',
            //          product: '...', serial: '...'},
            //         {connector: 'HDMI-1', vendor: '...',
            //          product: '...', serial: '...'},
            //     ],
            // };
            // Each value is an array: mirrored displays share one logical
            // monitor. Copy specifications without freezing the input objects.
            const physicalMonitors =
                monitorMembers[monitorGeometry.monitorIndex] ?? [];

            const physicalSpecifications = physicalMonitors.map(
                physicalMonitor => Object.freeze({
                    connector: physicalMonitor.connector ?? '',
                    vendor: physicalMonitor.vendor ?? '',
                    product: physicalMonitor.product ?? '',
                    serial: physicalMonitor.serial ?? '',
                })
            );

            return Object.freeze({
                monitorIndex: monitorGeometry.monitorIndex,
                width: logicalWidth,
                height: logicalHeight,
                members: Object.freeze(physicalSpecifications),
            });
        });

        const profileKey =
            this._createProfileKey(this.namespace, logicalMonitors);

        // Stored profile shape: {namespace, key, monitors: [
        //     {monitorIndex, width, height, members: [
        //         {connector, vendor, product, serial}, ...
        //     ]}, ...
        // ]}.
        // Live monitor/member order is preserved; only key inputs are sorted.
        this.profile = Object.freeze({
            namespace: this.namespace,
            key: profileKey,
            monitors: Object.freeze(logicalMonitors),
        });

        this._registerCurrentProfile();
    }

    _registerCurrentProfile() {
        const profileKey = this.profile.key;

        // Remember the first snapshot for each exact key. Later snapshots
        // retain current indices in this.profile without replacing history.
        // Saved monitor indices are historical, not rendering destinations.
        if (!this.profiles.has(profileKey))
            this.profiles.set(profileKey, this.profile);

        this.activeProfileKey = profileKey;
    }

    _createProfileKey(desktopNamespace, logicalMonitors) {
        // Canonical JSON encoding preserves field boundaries. Sort encoded
        // physical tuples within each group, then encoded logical groups.
        // Thus member order and GNOME enumeration cannot affect the key;
        // group boundaries still distinguish mirrored and extended displays.
        // Sorting costs O(m log m + sum(k log k)), excluding string lengths,
        // for m logical monitors with k physical members in each group.
        // Missing specifications can collide; connector changes change keys.
        // No speculative identity recovery or persistent slot is introduced.
        const canonicalLogicalMonitors = logicalMonitors.map(
            logicalMonitor => {
                const canonicalPhysicalSpecifications =
                    logicalMonitor.members.map(physicalSpecification =>
                        JSON.stringify([
                            physicalSpecification.connector,
                            physicalSpecification.vendor,
                            physicalSpecification.product,
                            physicalSpecification.serial,
                        ])).sort();

                return JSON.stringify({
                    width: logicalMonitor.width,
                    height: logicalMonitor.height,
                    members: canonicalPhysicalSpecifications,
                });
            }
        ).sort();

        return JSON.stringify({
            namespace: desktopNamespace,
            monitors: canonicalLogicalMonitors,
        });
    }
}
