---
'@opulonjs/media': minor
---

Media details has a Crop button for JPEG, PNG, WebP and AVIF images. Drag or resize the frame, type an exact width and height in pixels, pan the image and zoom it. Save crop replaces the file like Replace file does, so pages using the item show the cropped version; Save as copy adds the crop as a new item named `<name>-cropped`. An AVIF is saved as WebP. The crop happens in the browser at the source resolution and goes through the existing replace and upload endpoints. The cropper (`cropperjs`) loads only when Crop is opened.
