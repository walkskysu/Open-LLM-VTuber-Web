// 配置类型定义
export interface LLMConfig {
  LLM_API_KEY: string;
  LLM_API_URL: string;
  LLM_API_MODEL: string;
  SYSTEM_PROMPT: string;
}

// 获取配置
export const getLLMConfig = async (): Promise<LLMConfig> => {
  try {
    // 使用Electron的ipcRenderer从main进程读取config.json
    const config = await window.electron.ipcRenderer.invoke('read-config');
    if (!config) {
      throw new Error('Failed to read config.json');
    }
    return {
      LLM_API_KEY: config.LLM_API_KEY,
      LLM_API_URL: config.LLM_API_URL,
      LLM_API_MODEL: config.LLM_API_MODEL,
      SYSTEM_PROMPT: config.SYSTEM_PROMPT
    };
  } catch (error) {
    console.error('Error getting LLM config:', error);
    // 返回默认配置
    return {
      LLM_API_KEY: '',
      LLM_API_URL: '',
      LLM_API_MODEL: '',
      SYSTEM_PROMPT: ''
    };
  }
};

// 消息类型定义
export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// 调用大模型API
export const callLLMAPI = async (messages: Message[]): Promise<string> => {
  const llmConfig = await getLLMConfig();
  
  try {
    const response = await fetch(llmConfig.LLM_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${llmConfig.LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: llmConfig.LLM_API_MODEL,
        messages: [
          { role: 'system', content: llmConfig.SYSTEM_PROMPT },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 1000
      })
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    const data = await response.json();
    return data.choices[0].message.content;
  } catch (error) {
    console.error('Error calling LLM API:', error);
    throw error;
  }
};

// 调用大模型API（流式响应）
export const callLLMAPIStream = async (messages: Message[], onChunk: (chunk: string) => void): Promise<void> => {
  const llmConfig = await getLLMConfig();
  
  try {
    const response = await fetch(llmConfig.LLM_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${llmConfig.LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: llmConfig.LLM_API_MODEL,
        messages: [
          { role: 'system', content: llmConfig.SYSTEM_PROMPT },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 1000,
        stream: true
      })
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('No reader available');
    }
    
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      buffer += decoder.decode(value, { stream: true });
      
      // 处理SSE格式
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      
      for (const line of lines) {
        const lineTrimmed = line.trim();
        if (!lineTrimmed) continue;
        if (lineTrimmed.startsWith(':')) continue;
        
        const dataIndex = lineTrimmed.indexOf('data: ');
        if (dataIndex === -1) continue;
        
        const data = lineTrimmed.slice(dataIndex + 6);
        if (data === '[DONE]') continue;
        
        try {
          const json = JSON.parse(data);
          const content = json.choices[0].delta.content;
          if (content) {
            onChunk(content);
          }
        } catch (e) {
          console.error('Error parsing JSON:', e);
        }
      }
    }
  } catch (error) {
    console.error('Error calling LLM API (stream):', error);
    throw error;
  }
};