import { useState } from 'react';
import { useAiState } from '@/context/ai-state-context';
import { useInterrupt } from '@/components/canvas/live2d';
import { useChatHistory } from '@/context/chat-history-context';
import { useVAD } from '@/context/vad-context';
import { useMediaCapture } from '@/hooks/utils/use-media-capture';
import { callLLMAPIStream } from '@/services/llm-api-service';

export function useTextInput() {
  const [inputText, setInputText] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const { aiState, setAiState } = useAiState();
  const { interrupt } = useInterrupt();
  const { appendHumanMessage, appendAIMessage, setFullResponse, clearResponse } = useChatHistory();
  const { stopMic, autoStopMic } = useVAD();
  const { captureAllMedia } = useMediaCapture();

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
  };

  const handleSend = async () => {
    if (!inputText.trim()) return;
    if (aiState === 'thinking-speaking') {
      interrupt();
    }

    const images = await captureAllMedia();
    const userMessage = inputText.trim();

    appendHumanMessage(userMessage);
    setAiState('thinking-speaking');
    clearResponse();
    setFullResponse('');

    try {
      // 转换为大模型API需要的消息格式
      const messages = [
        { role: 'user', content: userMessage }
      ];

      // 调用大模型API的流式接口
      await callLLMAPIStream(messages, (chunk) => {
        appendAIMessage(chunk);
        setFullResponse(prev => prev + chunk);
      });
    } catch (error) {
      console.error('Error calling LLM API:', error);
      appendAIMessage('抱歉，我遇到了一些问题，无法回答您的问题。');
    } finally {
      setAiState('idle');
    }

    if (autoStopMic) stopMic();
    setInputText('');
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isComposing) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCompositionStart = () => setIsComposing(true);
  const handleCompositionEnd = () => setIsComposing(false);

  return {
    inputText,
    setInputText: handleInputChange,
    handleSend,
    handleKeyPress,
    handleCompositionStart,
    handleCompositionEnd,
  };
}
