/* eslint-disable jsdoc/require-jsdoc -- Internal diagnostic projections and observers. */
/* SPDX-License-Identifier: GPL-3.0-or-later */
import {beginTrace, traceLayoutPayload} from './startupTrace.js';

let layoutSequence = 0;
let saveSequence = 0;

// Explicit projections avoid traversing GTK actors, promises or live managers.
export function layoutItems(items = []) {
    return items.map(item => ({
        uri: item.uri, savedCoordinates: item.savedCoordinates,
        temporarySavedPosition: item.temporarySavedPosition,
        dropCoordinates: item.dropCoordinates, monitorIndex: item._monitorIndex,
        pendingPlacementReason: item.pendingPlacementReason,
    }));
}

export function layoutManifest(manager, request, items = []) {
    return {
        ...request,
        operationFlags: Object.fromEntries([
            ...['initialRead', 'redisplay', 'monitorschanged', 'gridschanged',
                'marginsChanged', 'snapToGrid', 'iconSizeChanged', 'unstack',
                'restorePositions', 'applyAffine', 'applyWebCola', 'applyHungarian']
                .map(flag => [flag, request.operationFlags?.[flag]]),
            ...Object.entries(request.operationFlags ?? {}),
        ]),
        sourceMonitorIndices: request.sourceMonitorIndices
            ? Object.fromEntries(request.sourceMonitorIndices) : undefined,
        items: layoutItems(items),
        currentConfiguration: manager._currentMonitorConfiguration,
        profileTransition: manager._profileTransition,
        gridGeometries: Object.fromEntries(manager._gridGeometries),
    };
}

export function traceDisplayPlan(manager, request, items, phase) {
    if (!manager)
        return;
    traceLayoutPayload('layout.plan.manifest', () => layoutManifest(manager, request, items), {
        ...manager._layoutTraceContext, phase,
    });
}

function state(manager) {
    return {
        profiles: Object.fromEntries(manager._rememberedLayouts),
        registeredProfiles: Object.fromEntries(manager._profiles),
        lastActiveProfileKeysByNamespace: manager._lastActiveProfileKeysByNamespace,
        pendingSaveId: manager._pendingSave?.traceContext?.saveId,
    };
}

function changes(before, after) {
    const result = [];
    for (const kind of ['icons', 'widgets']) {
        const previous = before?.placements?.[kind] ?? {};
        const next = after?.placements?.[kind] ?? {};
        for (const identity of new Set([...Object.keys(previous), ...Object.keys(next)])) {
            let action = 'retained';
            if (!Object.hasOwn(previous, identity))
                action = 'added';
            else if (!Object.hasOwn(next, identity))
                action = 'removed';
            else if (JSON.stringify(previous[identity]) !== JSON.stringify(next[identity]))
                action = 'updated';
            result.push({kind, identity, action, before: previous[identity], after: next[identity]});
        }
    }
    return result;
}

// Observe synchronous methods without converting their return values to promises.
// All diagnostic collection is isolated from the operation being observed.
export function instrumentLayoutManager(manager) {
    manager._layoutTraceContext = {};
    const methods = {
        _registerCurrentProfile: 'select',
        selectLayoutAdaptations: 'plan',
        applyRememberedIconPositions: 'restore',
        _transformLayout: 'transform',
        _refineAffineLayout: 'refine',
        _snapFilePositionsToGrid: 'assign',
        placeFilesOnDesktop: 'place',
        prepareStackedIconPositions: 'stack',
        createWidgetAffinePlacements: 'widgets',
        captureLayout: 'capture',
        reconcileLayout: 'reconcile',
        rememberAdaptedLayout: 'accept',
        _validateSavedState: 'format.validate',
        _loadProfiles: 'io.load',
    };
    for (const [method, verb] of Object.entries(methods)) {
        const original = manager[method];
        // Each observer intentionally allocates from the process-wide sequence.
        // eslint-disable-next-line no-loop-func
        manager[method] = function (...args) {
            const mutation = this.traceMutation?.();
            if (method === 'selectLayoutAdaptations' ||
                this.traceMutation && mutation?.mutationId !== this._layoutTraceContext.mutationId) {
                this._layoutTraceContext = {
                    layoutId: ++layoutSequence,
                    mutationId: mutation?.mutationId, trigger: mutation?.trigger,
                };
            }
            const context = {...this._layoutTraceContext};
            const stage = `layout.${verb}`;
            let finish = () => {};
            let before;
            try {
                finish = beginTrace(stage, {
                    ...context, count: Array.isArray(args[0]) ? args[0].length : undefined,
                });
                if (verb === 'reconcile' || verb === 'accept') {
                    before = this.rememberedLayout;
                    traceLayoutPayload(`${stage}.input`, () => ({
                        before, snapshot: args[0], iconUris: args[1],
                        widgetIds: args[2], placementAuthority: args[3] ?? 'user',
                    }), context);
                }
                if (verb === 'format.validate')
                    traceLayoutPayload(`${stage}.input`, () => args[0], context);
            } catch (_) { /* Diagnostics must not affect layout execution. */ }
            const complete = (result, error) => {
                try {
                    finish(error ? 'error' : 'complete', error ? {reason: 'operation-failed'} : {});
                    if (error) {
                        traceLayoutPayload(`${stage}.error`, () => ({error: String(error)}), context);
                    } else if (verb === 'plan') {
                        traceLayoutPayload('layout.plan.manifest', () => ({
                            ...layoutManifest(this, result),
                            preferences: {
                                keepArranged: args[2].keepArranged, keepStacked: args[2].keepStacked,
                                freePositionIcons: args[2].freePositionIcons,
                                sortOrder: args[2].sortOrder, startCorner: args[2].startCorner,
                                sortSpecialFolders: args[2].sortSpecialFolders,
                                showOnSecondaryMonitor: args[2].showOnSecondaryMonitor,
                            },
                        }), context);
                    } else if (verb === 'reconcile' || verb === 'accept') {
                        traceLayoutPayload(`${stage}.output`, () => ({
                            after: this.rememberedLayout,
                            changes: changes(before, this.rememberedLayout),
                            pendingSaveId: this._pendingSave?.traceContext?.saveId,
                            persistenceScheduled: Boolean(this._pendingSave),
                        }), context);
                    } else if (verb === 'select' || verb === 'io.load' || verb === 'format.validate') {
                        traceLayoutPayload(`${stage}.output`, () => ({
                            state: state(this), result,
                            configuration: this._currentMonitorConfiguration,
                            correspondence: this._destinationMonitorIndices
                                ? Object.fromEntries(this._destinationMonitorIndices) : null,
                        }), context);
                    } else {
                        traceLayoutPayload(`${stage}.output`, () => ({
                            items: ['restore', 'transform', 'refine', 'assign', 'place', 'stack'].includes(verb)
                                ? layoutItems(args[0]) : undefined,
                            result,
                        }), context);
                    }
                } catch (_) { /* Diagnostic failure cannot replace the result. */ }
            };
            let result;
            try {
                result = original.apply(this, args);
            } catch (error) {
                complete(undefined, error);
                throw error;
            }
            if (result instanceof Promise) {
                return result.then(value => {
                    complete(value);
                    return value;
                }, error => {
                    complete(undefined, error);
                    throw error;
                });
            }
            complete(result);
            return result;
        };
    }
}

export function nextLayoutSave(context) {
    return {...context, saveId: ++saveSequence};
}
