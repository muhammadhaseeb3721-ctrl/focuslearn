import { useState, useEffect, useRef } from 'react'
import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  List,
  ListItem,
  Chip,
  Menu,
  MenuItem,
  IconButton,
  Divider,
  Stack,
  Alert
} from '@mui/material'
import {
  Send,
  Save,
  FileDownload,
  PictureAsPdf,
  Description,
  Image,
  Delete,
  Add
} from '@mui/icons-material'
import { Capacitor } from '@capacitor/core'
import { askLectureQuestion } from '../services/api'
// html2canvas will be imported dynamically when needed
import './QuestionAssistant.css'

const QuestionAssistant = () => {
  const [messages, setMessages] = useState([])
  const [notepad, setNotepad] = useState([])
  const [input, setInput] = useState('')
  const [exportMenuAnchor, setExportMenuAnchor] = useState(null)
  const [saveStatus, setSaveStatus] = useState('')
  const [isAnswering, setIsAnswering] = useState(false)
  const [chatError, setChatError] = useState('')
  const messagesEndRef = useRef(null)
  const notepadRef = useRef(null)

  // Load saved notepad from localStorage on mount
  useEffect(() => {
    const savedNotepad = localStorage.getItem('questionAssistantNotepad')
    if (savedNotepad) {
      try {
        setNotepad(JSON.parse(savedNotepad))
      } catch (e) {
        console.error('Error loading saved notepad:', e)
      }
    }
  }, [])


  // Auto-save notepad when it changes
  useEffect(() => {
    if (notepad.length > 0) {
      const autoSaveTimer = setTimeout(() => {
        try {
          localStorage.setItem('questionAssistantNotepad', JSON.stringify(notepad))
        } catch (e) {
          console.error('Error auto-saving notepad:', e)
        }
      }, 1000) // Auto-save after 1 second of no changes
      return () => clearTimeout(autoSaveTimer)
    }
  }, [notepad])

  // Scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Save notepad to localStorage
  const saveNotepad = () => {
    try {
      localStorage.setItem('questionAssistantNotepad', JSON.stringify(notepad))
      setSaveStatus('Saved!')
      setTimeout(() => setSaveStatus(''), 2000)
    } catch (e) {
      setSaveStatus('Error saving')
      console.error('Error saving notepad:', e)
    }
  }

  // Send a message to the backend Gemini integration
  const sendMessage = async () => {
    if (!input.trim()) return

    const question = input.trim()
    const userMessage = { role: 'user', content: question }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setChatError('')
    setIsAnswering(true)

    try {
      const sessionId = localStorage.getItem('currentSessionId')
      const result = await askLectureQuestion(question, messages, sessionId)
      setMessages((prev) => [...prev, {
        role: 'gemini',
        content: result.answer || 'No answer was generated. Please try again.',
      }])
    } catch (error) {
      setChatError(error.message || 'Unable to answer the question.')
    } finally {
      setIsAnswering(false)
    }
  }

  // Summarize user questions and add to notepad
  const summarizeToNotepad = () => {
    // Get the last user message
    const lastUserMsg = [...messages].reverse().find(msg => msg.role === 'user')
    if (lastUserMsg) {
      const summaryPoint = `• ${lastUserMsg.content} (unclear)`
      setNotepad(prev => [...prev, summaryPoint])
    }
  }

  // Edit notepad items
  const updateNotepadItem = (index, value) => {
    const updated = [...notepad]
    updated[index] = value
    setNotepad(updated)
  }

  // Delete notepad item
  const deleteNotepadItem = (index) => {
    setNotepad(prev => prev.filter((_, i) => i !== index))
  }

  // Export functions
  const exportToPDF = async () => {
    try {
      const content = notepad.join('\n\n')
      if (!content || content.trim() === '') {
        alert('No content to export. Please add some notes to the notepad first.')
        return
      }

      console.log('Exporting to PDF, platform:', Capacitor.isNativePlatform() ? 'iOS' : 'Web')

      // Use Capacitor Share for iOS
      if (Capacitor.isNativePlatform()) {
        try {
          const { Share } = await import('@capacitor/share')
          console.log('Using Share plugin for PDF export on iOS')
          const result = await Share.share({
            title: 'Question Notepad Export',
            text: `Question Notepad Export\nExported on: ${new Date().toLocaleString()}\n\n${content}`,
            dialogTitle: 'Share your notepad'
          })
          console.log('Share result:', result)
          return
        } catch (shareErr) {
          console.error('Share error:', shareErr)
          alert('Share failed: ' + (shareErr.message || 'Unknown error') + '. Trying clipboard...')
          // Try clipboard as fallback
          if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
              await navigator.clipboard.writeText(`Question Notepad Export\nExported on: ${new Date().toLocaleString()}\n\n${content}`)
              alert('Content copied to clipboard!')
              return
            } catch (clipErr) {
              console.log('Clipboard error:', clipErr)
            }
          }
          // Final fallback: show content
          alert(`Question Notepad Export\n\nExported on: ${new Date().toLocaleString()}\n\n${content}`)
          return
        }
      }

      // Web method
      openPrintWindow(content)
    } catch (err) {
      console.error('Error exporting to PDF:', err)
      alert('Error exporting to PDF: ' + (err.message || 'Please try again.'))
    }
  }

  const openPrintWindow = (content) => {
    try {
      const printWindow = window.open('', '_blank')
      if (!printWindow) {
        alert('Please allow pop-ups to export as PDF')
        return
      }

      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Question Notepad Export</title>
            <meta charset="UTF-8">
            <style>
              body { 
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; 
                padding: 20px; 
                line-height: 1.6;
                color: #2E2E2E;
                background: #ECECEC;
              }
              h1 { 
                color: #2E2E2E; 
                margin-bottom: 10px;
              }
              .note-item { 
                margin-bottom: 15px; 
                padding: 15px; 
                border-left: 3px solid #A7CDB8;
                background: white;
                border-radius: 4px;
              }
              @media print {
                body { background: white; }
              }
            </style>
          </head>
          <body>
            <h1>Question Notepad</h1>
            <p><strong>Exported on:</strong> ${new Date().toLocaleString()}</p>
            <div>${content.split('\n\n').map(note => `<div class="note-item">${note.replace(/\n/g, '<br>')}</div>`).join('')}</div>
            <script>
              window.onload = function() {
                setTimeout(function() {
                  window.print();
                }, 250);
              };
            </script>
          </body>
        </html>
      `)
      printWindow.document.close()
    } catch (err) {
      console.error('Error opening print window:', err)
      alert('Error opening print dialog. Please try again.')
    }
  }

  const exportToWord = async () => {
    try {
      const content = notepad.join('\n\n')
      if (!content || content.trim() === '') {
        alert('No content to export. Please add some notes to the notepad first.')
        return
      }

      console.log('Exporting to Word, platform:', Capacitor.isNativePlatform() ? 'iOS' : 'Web')

      // Use Capacitor Share plugin for iOS
      if (Capacitor.isNativePlatform()) {
        try {
          const { Share } = await import('@capacitor/share')
          console.log('Using Share plugin for iOS')
          const result = await Share.share({
            title: 'Question Notepad Export',
            text: `Question Notepad Export\nExported on: ${new Date().toLocaleString()}\n\n${content}`,
            dialogTitle: 'Share your notepad'
          })
          console.log('Share result:', result)
          return
        } catch (shareErr) {
          console.error('Share plugin error:', shareErr)
          alert('Share failed: ' + (shareErr.message || 'Unknown error') + '. Trying fallback method...')
          // Fall through to text sharing
        }
      }

      // For iOS fallback or web: try clipboard first
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(`Question Notepad Export\nExported on: ${new Date().toLocaleString()}\n\n${content}`)
          alert('Content copied to clipboard! You can paste it into any app.')
          return
        } catch (clipErr) {
          console.log('Clipboard error:', clipErr)
        }
      }

      // Final fallback: show content in alert
      alert(`Question Notepad Export\n\nExported on: ${new Date().toLocaleString()}\n\n${content}`)
    } catch (err) {
      console.error('Error exporting to Word:', err)
      alert('Error exporting to Word: ' + (err.message || 'Please try again.'))
    }
  }

  // Helper function to convert blob to base64
  const blobToBase64 = (blob) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => {
        const base64 = reader.result.split(',')[1]
        resolve(base64)
      }
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  }

  const exportToJPG = async () => {
    try {
      if (!notepadRef.current) {
        alert('No content to export. Please add some notes to the notepad first.')
        return
      }

      if (notepad.length === 0) {
        alert('No content to export. Please add some notes to the notepad first.')
        return
      }

      // Import html2canvas dynamically to ensure it's loaded
      const html2canvas = (await import('html2canvas')).default

      // Create a canvas to render the notepad
      const canvas = await html2canvas(notepadRef.current, {
        backgroundColor: '#ECECEC',
        scale: 2,
        logging: false,
        useCORS: true,
        allowTaint: true
      })

      canvas.toBlob(async (blob) => {
        if (!blob) {
          alert('Error creating image. Please try again.')
          setExportMenuAnchor(null)
          return
        }

        // Use Capacitor Share plugin for iOS
        if (Capacitor.isNativePlatform()) {
          try {
            console.log('iOS detected, using Share plugin for JPG export')
            const { Share } = await import('@capacitor/share')
            
            // Convert canvas to data URL for sharing
            const dataUrl = canvas.toDataURL('image/jpeg', 0.95)
            
            // For iOS, try sharing the image directly using data URL
            // First try with Filesystem + Share
            try {
              const { Filesystem, Directory } = await import('@capacitor/filesystem')
              const base64 = dataUrl.split(',')[1] // Remove data:image/jpeg;base64, prefix
              const fileName = `question-notepad-${Date.now()}.jpg`
              
              console.log('Saving file to Documents directory:', fileName)
              
              await Filesystem.writeFile({
                path: fileName,
                data: base64,
                directory: Directory.Documents,
              })
              
              console.log('File saved, getting URI...')
              
              const fileUri = await Filesystem.getUri({
                path: fileName,
                directory: Directory.Documents,
              })
              
              console.log('File URI:', fileUri.uri)
              
              await Share.share({
                title: 'Question Notepad Export',
                text: 'My lecture questions',
                url: fileUri.uri,
                dialogTitle: 'Share your notepad image'
              })
              
              console.log('Share completed')
              return
            } catch (fsErr) {
              console.log('Filesystem method failed, trying direct share:', fsErr)
              // Fallback: try sharing with data URL (may not work on all iOS versions)
              // For now, show image in new window as fallback
              const newWindow = window.open()
              if (newWindow) {
                newWindow.document.write(`
                  <html>
                    <head><title>Question Notepad Export</title></head>
                    <body style="margin:0; padding:20px; background:#ECECEC;">
                      <h2>Question Notepad Export</h2>
                      <p>Long press the image below to save it:</p>
                      <img src="${dataUrl}" style="max-width: 100%; border: 2px solid #A7CDB8; border-radius: 8px;" />
                    </body>
                  </html>
                `)
                alert('Image opened in new window. Long press the image to save it to your Photos.')
                return
              }
              throw fsErr
            }
          } catch (shareErr) {
            console.error('Share plugin error:', shareErr)
            alert('Share failed: ' + (shareErr.message || 'Unknown error') + '. Opening image in new window...')
            // Fall through to web download method
          }
        }

        // Web download method - works on web and as fallback
        try {
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.download = `question-notepad-${new Date().toISOString().split('T')[0]}.jpg`
          link.href = url
          link.style.display = 'none'
          document.body.appendChild(link)
          link.click()
          setTimeout(() => {
            document.body.removeChild(link)
            URL.revokeObjectURL(url)
          }, 200)
        } catch (downloadErr) {
          console.error('Download error:', downloadErr)
          // Fallback: show image in new window
          const imageUrl = canvas.toDataURL('image/jpeg', 0.95)
          const newWindow = window.open()
          if (newWindow) {
            newWindow.document.write(`<img src="${imageUrl}" style="max-width: 100%;" />`)
            newWindow.document.title = 'Question Notepad Export'
          } else {
            alert('Please allow pop-ups to export the image, or use the Share option on iOS.')
          }
        }
      }, 'image/jpeg', 0.95)
    } catch (err) {
      console.error('Error exporting to JPG:', err)
      alert('Error exporting to JPG: ' + (err.message || 'Please try again.'))
    }
  }

  const handleExportMenuOpen = (event) => {
    setExportMenuAnchor(event.currentTarget)
  }

  const handleExportMenuClose = () => {
    setExportMenuAnchor(null)
  }

  return (
    <Box className="question-assistant" sx={{ p: 3 }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h3" gutterBottom sx={{ fontWeight: 600 }}>
          💬 Question Assistant
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Ask questions about unclear parts of the lecture
        </Typography>
      </Box>

      <Stack spacing={3} direction={{ xs: 'column', md: 'row' }} sx={{ alignItems: 'flex-start' }}>
        {/* Chat Panel */}
        <Paper className="qa-chat-panel" elevation={3} sx={{ flex: 1, minWidth: { xs: '100%', md: '400px' }, borderRadius: 3, overflow: 'hidden' }}>
          <Box className="qa-chat-header" sx={{ p: 2, bgcolor: 'primary.main', color: 'white' }}>
            <Typography variant="h6" sx={{ fontWeight: 600 }}>
              Chat with AI Assistant
            </Typography>
          </Box>
          <Box className="qa-chat-messages" sx={{ height: '400px', overflowY: 'auto', p: 2 }}>
            {messages.length === 0 ? (
              <Alert severity="info" sx={{ mt: 2 }}>
                Start a conversation by asking a question about the lecture!
              </Alert>
            ) : (
              <List>
                {messages.map((msg, i) => (
                  <ListItem
                    key={i}
                    className={msg.role === 'user' ? 'qa-message-user' : 'qa-message-ai'}
                    sx={{
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      mb: 2,
                      bgcolor: msg.role === 'user' ? 'primary.light' : 'grey.100',
                      borderRadius: 2,
                      p: 2,
                    }}
                  >
                    <Chip
                      label={msg.role === 'user' ? 'You' : 'AI Assistant'}
                      size="small"
                      color={msg.role === 'user' ? 'primary' : 'default'}
                      sx={{ mb: 1 }}
                    />
                    <Typography variant="body1">{msg.content}</Typography>
                  </ListItem>
                ))}
                {isAnswering && (
                  <ListItem
                    className="qa-message-ai"
                    sx={{ flexDirection: 'column', alignItems: 'flex-start', mb: 2, bgcolor: 'grey.100', borderRadius: 2, p: 2 }}
                  >
                    <Chip label="AI Assistant" size="small" sx={{ mb: 1 }} />
                    <Typography variant="body1" color="text.secondary">Thinking...</Typography>
                  </ListItem>
                )}
                <div ref={messagesEndRef} />
              </List>
            )}
            {chatError && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {chatError}
              </Alert>
            )}
          </Box>
          <Divider />
          <Box className="qa-input-area" sx={{ p: 2 }}>
            <TextField
              fullWidth
              multiline
              maxRows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="What's unclear in lectures? What do you want to ask today?"
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage()}
              variant="outlined"
              size="small"
              sx={{ mb: 2 }}
            />
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                startIcon={<Send />}
                onClick={sendMessage}
                disabled={!input.trim() || isAnswering}
                sx={{ textTransform: 'none' }}
              >
                Send
              </Button>
              <Button
                variant="outlined"
                startIcon={<Add />}
                onClick={summarizeToNotepad}
                disabled={messages.length === 0}
                sx={{ textTransform: 'none' }}
              >
                Add to Notepad
              </Button>
            </Stack>
          </Box>
        </Paper>

        {/* Editable Notepad */}
        <Paper
          ref={notepadRef}
          className="qa-notepad-panel"
          elevation={3}
          sx={{ flex: 1, minWidth: { xs: '100%', md: '400px' }, borderRadius: 3, overflow: 'hidden' }}
        >
          <Box className="qa-notepad-header" sx={{ p: 2, bgcolor: 'secondary.main', color: 'white' }}>
            <Typography variant="h6" sx={{ fontWeight: 600, mb: 0.5 }}>
              📝 Notepad (Editable Questions)
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.9 }}>
              Questions you want to review later
            </Typography>
          </Box>
          <Box className="qa-notepad-body" sx={{ p: 2 }}>
            <Box sx={{ mb: 2 }}>
              <Box sx={{ 
                display: 'flex', 
                flexDirection: 'row', 
                alignItems: 'center', 
                gap: 1, 
                flexWrap: 'wrap',
                WebkitAlignItems: 'center',
                WebkitBoxAlign: 'center'
              }}>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<Save sx={{ width: '18px', height: '18px', display: 'block' }} />}
                  onClick={saveNotepad}
                  sx={{ 
                    textTransform: 'none',
                    minWidth: 'auto',
                    padding: '6px 12px',
                    height: '32px',
                    minHeight: '32px',
                    maxHeight: '32px',
                    margin: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    WebkitBoxAlign: 'center',
                    WebkitBoxPack: 'center',
                    verticalAlign: 'middle',
                    boxSizing: 'border-box'
                  }}
                >
                  Save
                </Button>
                {saveStatus && (
                  <Chip label={saveStatus} color="success" size="small" />
                )}
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<FileDownload sx={{ width: '18px', height: '18px', display: 'block' }} />}
                  onClick={handleExportMenuOpen}
                  sx={{ 
                    textTransform: 'none',
                    minWidth: 'auto',
                    padding: '6px 12px',
                    height: '32px',
                    minHeight: '32px',
                    maxHeight: '32px',
                    margin: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    WebkitBoxAlign: 'center',
                    WebkitBoxPack: 'center',
                    verticalAlign: 'middle',
                    boxSizing: 'border-box',
                    pointerEvents: 'auto',
                    cursor: 'pointer'
                  }}
                >
                  Export
                </Button>
              </Box>
              <Menu
                anchorEl={exportMenuAnchor}
                open={Boolean(exportMenuAnchor)}
                onClose={handleExportMenuClose}
                slotProps={{
                  paper: {
                    sx: {
                      zIndex: 10000,
                    }
                  }
                }}
                container={() => document.querySelector('.apple-modal-base') || document.body}
              >
                <MenuItem onClick={async () => { 
                  handleExportMenuClose();
                  await new Promise(resolve => setTimeout(resolve, 100));
                  exportToPDF(); 
                }}>
                  <PictureAsPdf sx={{ mr: 1 }} />
                  Export as PDF
                </MenuItem>
                <MenuItem onClick={async () => { 
                  handleExportMenuClose();
                  await new Promise(resolve => setTimeout(resolve, 100));
                  await exportToWord(); 
                }}>
                  <Description sx={{ mr: 1 }} />
                  Export as Word
                </MenuItem>
                <MenuItem onClick={async () => { 
                  handleExportMenuClose();
                  await new Promise(resolve => setTimeout(resolve, 100));
                  await exportToJPG(); 
                }}>
                  <Image sx={{ mr: 1 }} />
                  Export as JPG
                </MenuItem>
              </Menu>
            </Box>
            {notepad.length === 0 ? (
              <Alert severity="info">
                No questions in notepad yet. Ask a question and click "Add to Notepad" to save it here.
              </Alert>
            ) : (
              <Stack spacing={2}>
                {notepad.map((note, i) => (
                  <Box key={i} sx={{ position: 'relative' }}>
                    <TextField
                      fullWidth
                      multiline
                      rows={3}
                      value={note}
                      onChange={(e) => updateNotepadItem(i, e.target.value)}
                      placeholder="Edit your question..."
                      variant="outlined"
                      size="small"
                    />
                    <IconButton
                      size="small"
                      onClick={() => deleteNotepadItem(i)}
                      sx={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        color: 'error.main',
                      }}
                      aria-label="Delete note"
                    >
                      <Delete />
                    </IconButton>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>
        </Paper>
      </Stack>
    </Box>
  )
}

export default QuestionAssistant

