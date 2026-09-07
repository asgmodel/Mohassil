import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';

// Use UNPKG which is more reliable for the mjs worker distribution
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

export const parseSingleFile = async (file: File): Promise<{title: string, content: string}> => {
  const extension = file.name.split('.').pop()?.toLowerCase();
  
  if (extension === 'pdf') {
     return new Promise((resolve, reject) => {
       const reader = new FileReader();
       reader.onload = async function() {
          try {
             const typedarray = new Uint8Array(this.result as ArrayBuffer);
             const pdf = await pdfjsLib.getDocument(typedarray).promise;
             let fullText = '';
             for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map((item: any) => item.str).join(' ');
                fullText += `--- الصفحة ${i} ---\n${pageText}\n\n`;
             }
             resolve({ title: file.name, content: fullText.trim() });
          } catch (e) {
             console.error("PDF Parsing error", e);
             reject(e);
          }
       };
       reader.onerror = () => reject(new Error("Failed to read PDF file"));
       reader.readAsArrayBuffer(file);
     });
  } else if (extension === 'docx' || extension === 'doc') {
     return new Promise((resolve, reject) => {
       const reader = new FileReader();
       reader.onload = async function() {
          try {
             const arrayBuffer = this.result as ArrayBuffer;
             const result = await mammoth.extractRawText({ arrayBuffer });
             resolve({ title: file.name, content: result.value.trim() });
          } catch (e) {
             console.error("Word Parsing error", e);
             reject(e);
          }
       };
       reader.onerror = () => reject(new Error("Failed to read Word file"));
       reader.readAsArrayBuffer(file);
     });
  } else if (extension === 'json') {
     return new Promise((resolve) => {
       const reader = new FileReader();
       reader.onload = (e) => {
         try {
           const json = JSON.parse(e.target?.result as string);
           resolve({ title: file.name, content: JSON.stringify(json, null, 2) });
         } catch(err) {
           resolve({ title: file.name, content: e.target?.result as string });
         }
       };
       reader.readAsText(file, "UTF-8");
     });
  } else {
     return new Promise((resolve, reject) => {
        // Skip common binary files that we definitely can't parse as text
        const binaryExtensions = ['exe', 'dll', 'bin', 'zip', 'rar', '7z', 'jpg', 'jpeg', 'png', 'gif', 'mp4', 'mp3', 'wav', 'mov'];
        if (extension && binaryExtensions.includes(extension)) {
           resolve({ title: file.name, content: `[بيانات ثنائية - ${file.type}]` });
           return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
           let text = e.target?.result as string;
           // If we encounter replacement characters (U+FFFD), it means UTF-8 failed.
           // In Arabic context, it's often Windows-1256.
           if (text.includes('\uFFFD')) {
               const readerAr = new FileReader();
               readerAr.onload = (eAr) => {
                  resolve({ title: file.name, content: eAr.target?.result as string });
               };
               readerAr.onerror = () => resolve({ title: file.name, content: text });
               readerAr.readAsText(file, "windows-1256");
               return;
           }
           resolve({ title: file.name, content: text });
        };
        reader.onerror = () => reject(new Error("Failed to read text file"));
        reader.readAsText(file, "UTF-8");
     });
  }
};
