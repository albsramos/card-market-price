/**
 * True in the copy made by `make artifact`. It runs where no other site can be reached, so prices and pictures come
 * from bundled files.
 */
export const isSnapshotBuild = import.meta.env.MODE === 'artifact';
