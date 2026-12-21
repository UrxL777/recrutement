# Le serveur IA de RecrutSmart, emballé pour être hébergé en ligne (Railway, comme opendata ; marche aussi sur Hugging Face Spaces).
# Démarche :
#   1. un Python léger, puis les bibliothèques de requirements.txt
#   2. le modèle qui transforme les textes en vecteurs (fastembed) est téléchargé UNE FOIS, à la construction :
#      le serveur démarre ensuite sans rien télécharger
#   3. le serveur écoute sur le port donné par l'hébergeur (variable PORT de Railway), sinon 7860 (Hugging Face)
# Les clés (SUPABASE_URL, SUPABASE_SERVICE_KEY, GROQ_API_KEY) ne sont JAMAIS ici : elles sont rangées dans les
# « secrets » de l'hébergeur, et lues par main.py au démarrage.
FROM python:3.12-slim

# Hugging Face lance le conteneur avec l'utilisateur 1000 : on travaille avec lui
RUN useradd -m -u 1000 recrut
USER recrut
ENV PATH="/home/recrut/.local/bin:$PATH" \
    FASTEMBED_CACHE_PATH=/home/recrut/modeles \
    PYTHONUNBUFFERED=1
WORKDIR /home/recrut/app

COPY --chown=recrut requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Le modèle des vecteurs, téléchargé à la construction (même nom que dans analyse.py)
RUN python -c "from fastembed import TextEmbedding; TextEmbedding('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2')"

COPY --chown=recrut *.py .

EXPOSE 7860
CMD uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}
