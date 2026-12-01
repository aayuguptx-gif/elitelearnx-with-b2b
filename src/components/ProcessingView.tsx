import React, { useEffect, useState } from 'react';
import GenerationScreen from './GenerationScreen';

interface ProcessingViewProps {
  progress?: number;
  statusText?: string;
  topicTitle?: string;
}

export default function ProcessingView({ progress = 47, statusText, topicTitle }: ProcessingViewProps) {
  // Smooth simulated progress for visual elegance if given 0
  const [displayProgress, setDisplayProgress] = useState(progress > 0 ? progress : 12);

  useEffect(() => {
    if (progress > 0) {
      setDisplayProgress(progress);
    } else {
      const interval = setInterval(() => {
        setDisplayProgress(prev => {
          if (prev >= 95) return prev;
          return prev + Math.floor(Math.random() * 3) + 1;
        });
      }, 700);
      return () => clearInterval(interval);
    }
  }, [progress]);

  return (
    <GenerationScreen
      topicTitle={topicTitle || 'Creating Your Study Notes'}
      progress={displayProgress}
      currentStepText={statusText}
    />
  );
}
