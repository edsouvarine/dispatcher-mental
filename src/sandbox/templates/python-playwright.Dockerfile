FROM mcr.microsoft.com/playwright/python:v1.49.1-jammy
WORKDIR /sandbox

# Dépendances Python supplémentaires (playwright + libs déjà dans l'image de base)
RUN pip install --no-cache-dir \
    requests \
    pandas \
    python-dateutil \
    pypdf \
    reportlab \
    pdfrw \
    beautifulsoup4 \
    lxml

# Le script et les helpers seront copiés au runtime
COPY script.py .
COPY notion_helpers.py .
CMD ["python", "script.py"]
