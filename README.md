# PidgeonFriends

App Android che riconosce i tuoi piccioni preferiti con la fotocamera e li tiene come contatti: nome, dove li incontri, segni particolari e galleria di foto.

- **Riconosce dal vivo:** inquadri e sul piccione compare il nome, oppure "Forse…" o "Mai visto". Poi scatti e confermi.
- **Impara:** ogni foto confermata o corretta diventa un confronto in più per la volta dopo.
- **Galleria:** tutte le foto per mese e per amico, anche con più amici nella stessa foto. Quelle scattate con l'app vanno anche nell'album PidgeonFriends del telefono (Android 10 o successivo, si può spegnere).
- **Resta sul telefono:** l'app non ha il permesso per internet. C'è una copia di sicurezza in un solo file.

## Quanto ci azzecca

Misurato su 69 ritagli di 36 piccioni, presi da tre video. Con 7 amici salvati, uno a tre scatti ciascuno:

| | |
|---|---|
| il primo nome proposto è giusto | circa 3 volte su 4 |
| quello giusto è fra i primi tre | circa 9 volte su 10 |
| dice "È lui!" e sbaglia | 0 casi su 52 |

Le foto di confronto vengono dallo stesso video, quindi con la stessa luce: in strada può andare peggio. I piccioni grigi quasi uguali sono i più difficili.

## Come funziona

`app/www` è l'interfaccia, mostrata da `MainActivity.java`. Il riconoscimento gira in `worker.js` con ONNX Runtime:

1. YOLOX trova i piccioni (versione nano dal vivo, tiny sulla foto).
2. TinyViT, tagliato al terzo stadio, riassume il disegno delle penne in 256 numeri. A questi si aggiunge un istogramma dei colori.
3. `vision.js` confronta il risultato con le foto salvate.

## Compilare e provare

```
CHIAVE=mia.keystore CHIAVE_PASS=… VERSIONE=2 ./build.sh     # servono solo pacchetti Ubuntu, elencati nel file
python3 tests/test_ui.py CARTELLA_FOTO video.mjpeg uscita   # percorso completo in Chrome, con Playwright
javac -d /tmp/t app/java/app/pidgeonfriends/Store.java tests/StoreTest.java && java -cp /tmp/t StoreTest
```

Per aggiornare l'app senza perdere gli amici serve sempre la stessa chiave di firma. La chiave non è in questa repository.

## Componenti

[YOLOX](https://github.com/Megvii-BaseDetection/YOLOX) (Apache 2.0, pesi convertiti a 16 bit), [TinyViT](https://github.com/microsoft/Cream/tree/main/TinyViT) (MIT, tagliato e convertito), [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT), carattere [Gabarito](https://github.com/naipefoundry/gabarito) (OFL). I testi sono in `licenze/`. Piccioni di prova: video Pixabay con le [etichette di Kuncheva e colleghi](https://github.com/LucyKuncheva/Animal-Identification-from-Video), non inclusi qui.
