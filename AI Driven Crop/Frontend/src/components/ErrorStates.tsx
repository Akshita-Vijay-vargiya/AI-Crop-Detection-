import { ImageOff, AlertCircle, WifiOff, CheckCircle, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ErrorStateProps {
  type: 'no-image' | 'analysis-error' | 'no-results' | 'network-error';
  onRetry?: () => void;
  onUpload?: () => void;
}

export function ErrorState({ type, onRetry, onUpload }: ErrorStateProps) {
  const { t } = useTranslation();

  const states = {
    'no-image': {
      icon: <ImageOff className="size-16 text-gray-400" />,
      title: t('error_states.no_image_title', 'No image selected yet'),
      description: t('error_states.no_image_desc', 'Upload a clear photo of your crop leaves to get started with disease detection'),
      action: onUpload ? (
        <button
          onClick={onUpload}
          className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
        >
          <Upload className="size-5" />
          {t('error_states.upload_image', 'Upload Image')}
        </button>
      ) : null,
      tips: [
        t('error_states.no_image_tip1', 'Take photos in good lighting'),
        t('error_states.no_image_tip2', 'Focus on affected leaves'),
        t('error_states.no_image_tip3', 'Avoid blurry images'),
      ],
    },
    'analysis-error': {
      icon: <AlertCircle className="size-16 text-red-500" />,
      title: t('error_states.analysis_error_title', 'Unable to analyze image'),
      description: t('error_states.analysis_error_desc', 'We encountered an issue while analyzing your image. This could be due to:'),
      action: onRetry ? (
        <button
          onClick={onRetry}
          className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
        >
          {t('error_states.try_again', 'Try Again')}
        </button>
      ) : null,
      tips: [
        t('error_states.analysis_tip1', 'Image quality is too low'),
        t('error_states.analysis_tip2', "Image doesn't contain plant leaves"),
        t('error_states.analysis_tip3', 'File format not supported'),
        t('error_states.analysis_tip4', 'Image size is too large'),
      ],
    },
    'no-results': {
      icon: <CheckCircle className="size-16 text-green-500" />,
      title: t('error_states.no_results_title', 'No diseases detected'),
      description: t('error_states.no_results_desc', 'Great news! Your crop appears to be healthy. No signs of disease were found.'),
      action: null,
      tips: [
        t('error_states.no_results_tip1', 'Continue regular monitoring'),
        t('error_states.no_results_tip2', 'Maintain proper watering schedule'),
        t('error_states.no_results_tip3', 'Ensure adequate sunlight'),
        t('error_states.no_results_tip4', 'Practice crop rotation'),
      ],
    },
    'network-error': {
      icon: <WifiOff className="size-16 text-orange-500" />,
      title: t('error_states.network_error_title', 'Connection lost'),
      description: t('error_states.network_error_desc', 'Unable to connect to the server. Please check your internet connection.'),
      action: onRetry ? (
        <button
          onClick={onRetry}
          className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
        >
          {t('error_states.retry_connection', 'Retry Connection')}
        </button>
      ) : null,
      tips: [
        t('error_states.network_tip1', 'Check your internet connection'),
        t('error_states.network_tip2', 'Try again in a few moments'),
        t('error_states.network_tip3', 'Contact support if issue persists'),
      ],
    },
  };

  const state = states[type];

  return (
    <div className="flex flex-col items-center justify-center py-12 px-4">
      <div className="max-w-md w-full text-center">
        {/* Icon */}
        <div className="flex justify-center mb-6">
          {state.icon}
        </div>

        {/* Title */}
        <h3 className="text-gray-900 mb-3">{state.title}</h3>

        {/* Description */}
        <p className="text-gray-600 mb-6">{state.description}</p>

        {/* Tips */}
        {state.tips && (
          <div className="bg-gray-50 rounded-lg p-4 mb-6 text-left">
            <p className="text-sm text-gray-700 mb-2">
              {type === 'no-results'
                ? t('error_states.keep_healthy', 'Keep your crops healthy:')
                : t('error_states.possible_reasons', 'Possible reasons:')}
            </p>
            <ul className="space-y-1">
              {state.tips.map((tip, index) => (
                <li key={index} className="text-sm text-gray-600 flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Action Button */}
        {state.action && (
          <div className="flex justify-center">
            {state.action}
          </div>
        )}
      </div>
    </div>
  );
}
