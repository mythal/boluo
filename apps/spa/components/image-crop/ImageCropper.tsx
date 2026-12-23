import { ESCAPE_LAYER_PRIORITY, useEscapeLayer } from '@boluo/hooks/useEscapeLayer';
import RotateCcw from '@boluo/icons/RotateCcw';
import RotateCw from '@boluo/icons/RotateCw';
import ZoomIn from '@boluo/icons/ZoomIn';
import ZoomOut from '@boluo/icons/ZoomOut';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { cropImageForUpload } from '@boluo/utils/image-compress';
import { type FC, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { recordWarn } from '../../error';
import { useObjectUrl } from '../../hooks/useObjectUrl';
import { usePaneSlotContext } from '../../state/view.context';
import { usePaneFrame } from '../pane/PaneFrameContext';
import { PaneFooterBox } from '../PaneFooterBox';
import {
  CAMERA_EPSILON,
  clampCropCamera,
  computeImageCropArea,
  computeMaxZoom,
  CROP_ASPECT_RATIO,
  type CropCamera,
  type ImageCropPurpose,
  type ImageDimensions,
  INITIAL_CROP_CAMERA,
  isDefaultCropCamera,
  rotateCropCamera,
  sliderProgressToZoom,
  zoomToSliderProgress,
} from './crop-math';
import { ImageCropStage } from './ImageCropStage';

const ZOOM_BUTTON_FACTOR = 1.25;
const PLACEHOLDER_MAX_ZOOM = 4;

interface Props {
  file: File;
  purpose: ImageCropPurpose;
  onConfirm: (croppedFile: File) => void;
  onCancel: () => void;
}

const useRestoreFocusOnUnmount = () => {
  // Read during render, because hiding the form drops its focus before effects run.
  const [previousFocus] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      // Focus inside the cropper has fallen back to the body by now. Anywhere else, the user moved it.
      const focusWasLost = document.activeElement === document.body;
      if (focusWasLost && previousFocus instanceof HTMLElement) {
        previousFocus.focus({ preventScroll: true });
      }
    },
    [previousFocus],
  );
};

/** Takes over the body of the pane that asked for an image, so no dialog is stacked on it. */
export const ImageCropper: FC<Props> = ({ file, purpose, onConfirm, onCancel }) => {
  const intl = useIntl();
  const objectUrl = useObjectUrl(file);
  const aspect = CROP_ASPECT_RATIO[purpose];

  const [naturalSize, setNaturalSize] = useState<ImageDimensions | null>(null);
  const [camera, setCamera] = useState<CropCamera>(INITIAL_CROP_CAMERA);
  const [loadFailed, setLoadFailed] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  // The header's Back button can leave the crop view while the image is processed.
  const isMountedRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useRestoreFocusOnUnmount();

  const { expandHeight } = usePaneFrame();
  useEffect(() => expandHeight?.(), [expandHeight]);

  // Registered even while unfocused, so that Escape never closes the enclosing sheet and its form.
  const { focused } = usePaneSlotContext();
  useEscapeLayer(
    focused ? ESCAPE_LAYER_PRIORITY.FOCUSED_IMAGE_CROP : ESCAPE_LAYER_PRIORITY.IMAGE_CROP,
    () => {
      if (focused && !isApplying) onCancel();
    },
  );

  const maxZoom = naturalSize != null ? computeMaxZoom(naturalSize) : PLACEHOLDER_MAX_ZOOM;
  const sliderProgress = zoomToSliderProgress(camera.zoom, maxZoom);
  const controlsDisabled = isApplying || loadFailed || naturalSize == null;

  const handleZoomBy = (factor: number) => {
    if (naturalSize == null) return;
    setCamera((prev) =>
      clampCropCamera({ ...prev, zoom: prev.zoom * factor }, naturalSize, aspect),
    );
  };

  const handleSliderChange = (progress: number) => {
    if (naturalSize == null) return;
    const nextZoom = sliderProgressToZoom(progress, maxZoom);
    setCamera((prev) => clampCropCamera({ ...prev, zoom: nextZoom }, naturalSize, aspect));
  };

  const handleRotate = (direction: 'cw' | 'ccw') => {
    if (naturalSize == null) return;
    setCamera((prev) => rotateCropCamera(prev, naturalSize, aspect, direction));
  };

  const handleReset = () => setCamera(INITIAL_CROP_CAMERA);

  const handleApply = async () => {
    if (naturalSize == null || isApplying) return;
    setIsApplying(true);
    setApplyError(null);
    try {
      const cropArea = computeImageCropArea(camera, naturalSize, aspect);
      const croppedFile = await cropImageForUpload(file, purpose, cropArea);
      if (isMountedRef.current) onConfirm(croppedFile);
    } catch (error) {
      const { message, cause } = error as Error;
      recordWarn('Failed to crop the image', { message, cause });
      setApplyError(
        intl.formatMessage({ defaultMessage: 'Failed to crop the image. Please try again.' }),
      );
      setIsApplying(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="p-pane flex min-h-0 flex-col gap-3">
        {loadFailed ? (
          <ErrorMessageBox>
            <FormattedMessage defaultMessage="This image could not be loaded." />
          </ErrorMessageBox>
        ) : (
          <>
            <ImageCropStage
              src={objectUrl}
              aspect={aspect}
              camera={camera}
              naturalSize={naturalSize}
              disabled={isApplying}
              onCameraChange={setCamera}
              onImageLoad={setNaturalSize}
              onImageError={() => setLoadFailed(true)}
            />

            <div className="flex items-center gap-2">
              <Button
                small
                disabled={controlsDisabled || camera.zoom <= 1 + CAMERA_EPSILON}
                aria-label={intl.formatMessage({ defaultMessage: 'Zoom out' })}
                onClick={() => handleZoomBy(1 / ZOOM_BUTTON_FACTOR)}
                className="px-2"
              >
                <ZoomOut />
              </Button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={sliderProgress}
                disabled={controlsDisabled}
                aria-label={intl.formatMessage({ defaultMessage: 'Zoom' })}
                onChange={(event) => handleSliderChange(Number(event.target.value))}
                className="accent-brand-strong min-w-0 flex-1 cursor-pointer disabled:cursor-not-allowed"
              />
              <Button
                small
                disabled={controlsDisabled || camera.zoom >= maxZoom - CAMERA_EPSILON}
                aria-label={intl.formatMessage({ defaultMessage: 'Zoom in' })}
                onClick={() => handleZoomBy(ZOOM_BUTTON_FACTOR)}
                className="px-2"
              >
                <ZoomIn />
              </Button>
              <Button
                small
                disabled={controlsDisabled}
                aria-label={intl.formatMessage({ defaultMessage: 'Rotate left' })}
                title={intl.formatMessage({ defaultMessage: 'Rotate left' })}
                onClick={() => handleRotate('ccw')}
                className="px-2"
              >
                <RotateCcw />
              </Button>
              <Button
                small
                disabled={controlsDisabled}
                aria-label={intl.formatMessage({ defaultMessage: 'Rotate right' })}
                title={intl.formatMessage({ defaultMessage: 'Rotate right' })}
                onClick={() => handleRotate('cw')}
                className="px-2"
              >
                <RotateCw />
              </Button>
              <Button
                small
                disabled={controlsDisabled || isDefaultCropCamera(camera)}
                onClick={handleReset}
              >
                <FormattedMessage defaultMessage="Reset" />
              </Button>
            </div>
          </>
        )}

        {applyError != null && <ErrorMessageBox>{applyError}</ErrorMessageBox>}
      </div>

      <PaneFooterBox>
        <Button type="button" onClick={onCancel} disabled={isApplying}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={() => void handleApply()}
          disabled={controlsDisabled}
        >
          <FormattedMessage defaultMessage="Apply" />
        </Button>
      </PaneFooterBox>
    </div>
  );
};
