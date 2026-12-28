/** Photographing a list is only offered in the web app, which is what runs on the iPhone. */
export const canPickPhoto = false;

export const pickPhoto = (_onPhoto: (jpeg: Blob) => void, _onError: () => void): void => undefined;
